pub mod ai;
pub mod color;
pub mod db;
pub mod logging;
pub mod platform;

use base64::Engine as _;
use logging::{log_from_ui, redact};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{
    image::Image,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    ActivationPolicy, AppHandle, Manager, Runtime, State, WebviewWindow, WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tauri_plugin_log::{log, RotationStrategy, Target, TargetKind};
use tauri_plugin_positioner::{Position, WindowExt};

#[cfg(target_os = "macos")]
use window_vibrancy::{apply_vibrancy, NSVisualEffectMaterial};

use ai::extractor::{
    check_ollama_health as ollama_health, extract_brand_palette as run_brand_extract,
    BrandExtractionResult, OllamaStatus,
};
use color::naming::{describe_gradient_story, name_color_ciede2000, NamedColor};
use color::{
    color_info as compute_color_info, color_info_batch as compute_color_info_batch, ColorInfo,
    ColorInfoItem,
};
use platform::{current_platform, PickedColor, ScreenPicker};

const TRAY_BLUR_DEBOUNCE_MS: u64 = 150;

const LOG_FILE_NAME: &str = "colordesk-manager";
const LOG_MAX_BYTES: u128 = 512 * 1024;

/// The app's log: one small file in the system log folder (`~/Library/Logs/<bundle id>/`), rotated
/// so it cannot grow without bound. Messages name a command or a host, never a full URL or text a
/// person typed, because the file is something people are asked to send when they report a problem.
fn log_plugin<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
    let mut builder = tauri_plugin_log::Builder::new()
        .clear_targets()
        .target(Target::new(TargetKind::LogDir {
            file_name: Some(LOG_FILE_NAME.to_string()),
        }))
        .level(log::LevelFilter::Info)
        .max_file_size(LOG_MAX_BYTES)
        .rotation_strategy(RotationStrategy::KeepOne);
    if cfg!(debug_assertions) {
        builder = builder.target(Target::new(TargetKind::Stderr));
    }
    builder.build()
}

pub struct PopoverState {
    pub is_picking: AtomicBool,
    pub last_toggle_ms: AtomicU64,
    /// The user pinned the window: it stays in front when focus moves away, and keeps the place it was
    /// moved to instead of returning under the menu bar icon.
    pinned: AtomicBool,
}

impl Default for PopoverState {
    fn default() -> Self {
        Self {
            is_picking: AtomicBool::new(false),
            last_toggle_ms: AtomicU64::new(0),
            pinned: AtomicBool::new(false),
        }
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

impl PopoverState {
    /// Returns true if a focus-loss event should hide the popover.
    pub fn should_hide_on_blur(&self, now: u64) -> bool {
        if self.is_picking.load(Ordering::SeqCst) || self.is_pinned() {
            return false;
        }
        let last = self.last_toggle_ms.load(Ordering::SeqCst);
        now.saturating_sub(last) >= TRAY_BLUR_DEBOUNCE_MS
    }

    pub fn set_pinned(&self, pinned: bool) {
        self.pinned.store(pinned, Ordering::SeqCst);
    }

    pub fn is_pinned(&self) -> bool {
        self.pinned.load(Ordering::SeqCst)
    }

    /// Whether showing the window should put it back under the menu bar icon.
    pub fn should_anchor_to_tray(&self) -> bool {
        !self.is_pinned()
    }

    pub fn mark_toggled(&self, now: u64) {
        self.last_toggle_ms.store(now, Ordering::SeqCst);
    }

    /// Claims the picker. `None` when a pick is already running, so two picks can never overlap
    /// (the first to finish would otherwise clear the flag under the second).
    pub fn try_begin_pick(&self) -> Option<PickGuard<'_>> {
        self.is_picking
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .ok()
            .map(|_| PickGuard(&self.is_picking))
    }
}

/// Keeps `is_picking` set while it lives and clears it on every way out: a result, an error, a
/// cancelled sampler, or a panic in the picker task.
pub struct PickGuard<'a>(&'a AtomicBool);

impl Drop for PickGuard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

/// Problems found while starting up that the window should tell the user about.
#[derive(Default)]
pub struct StartupIssues(Mutex<Vec<String>>);

impl StartupIssues {
    pub fn push(&self, issue: String) {
        if let Ok(mut issues) = self.0.lock() {
            issues.push(issue);
        }
    }

    pub fn all(&self) -> Vec<String> {
        self.0
            .lock()
            .map(|issues| issues.clone())
            .unwrap_or_default()
    }
}

/// The message for a failed global-shortcut registration, or `None` when it worked. Losing the
/// shortcut must not stop the app from launching: the tray icon still opens the popover.
fn shortcut_issue<E: std::fmt::Display>(registration: Result<(), E>) -> Option<String> {
    registration.err().map(|e| {
        format!(
            "The global shortcut Cmd+Shift+C is unavailable ({e}); another app may be using it. \
             The menu bar icon still opens ColorDesk Manager."
        )
    })
}

const MENU_TOGGLE_ID: &str = "toggle";
const MENU_QUIT_ID: &str = "quit";

#[derive(Debug, PartialEq, Eq)]
enum TrayMenuAction {
    ToggleWindow,
    Quit,
}

fn tray_menu_action(id: &str) -> Option<TrayMenuAction> {
    match id {
        MENU_TOGGLE_ID => Some(TrayMenuAction::ToggleWindow),
        MENU_QUIT_ID => Some(TrayMenuAction::Quit),
        _ => None,
    }
}

fn toggle_popover<R: Runtime>(window: &WebviewWindow<R>, state: &PopoverState) {
    state.mark_toggled(now_ms());
    if window.is_visible().unwrap_or(false) {
        let _ = window.hide();
    } else {
        if state.should_anchor_to_tray() && window.move_window(Position::TrayCenter).is_err() {
            let _ = window.move_window(Position::TopRight);
        }
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Runs `work` on a blocking thread while holding the picker, so `is_picking` is cleared however
/// the work ends, and a second pick is refused instead of running alongside the first.
async fn run_guarded_pick<T, F>(state: &PopoverState, work: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    let Some(_guard) = state.try_begin_pick() else {
        log::warn!("color pick refused: one is already running");
        return Err("A color pick is already in progress".to_string());
    };
    let outcome = tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|e| {
            log::error!("color pick task failed: {}", redact(&e.to_string()));
            format!("Picker task failed: {e}")
        })?;
    if let Err(reason) = &outcome {
        log::warn!("color pick failed: {}", redact(reason));
    }
    outcome
}

#[tauri::command]
async fn pick_screen_color(
    app: AppHandle,
    state: State<'_, PopoverState>,
) -> Result<Option<PickedColor>, String> {
    run_guarded_pick(&state, move || current_platform().pick_color(&app)).await
}

#[tauri::command]
fn get_startup_issues(issues: State<'_, StartupIssues>) -> Vec<String> {
    issues.all()
}

#[tauri::command]
fn name_color_offline(hex: String) -> Result<NamedColor, String> {
    name_color_ciede2000(&hex)
}

#[tauri::command]
fn color_info(hex: String) -> Result<ColorInfo, String> {
    compute_color_info(&hex)
}

#[tauri::command]
fn color_info_batch(hexes: Vec<String>) -> Vec<ColorInfoItem> {
    compute_color_info_batch(&hexes)
}

#[tauri::command]
fn describe_gradient(start_hex: String, end_hex: String, angle_deg: f64) -> String {
    describe_gradient_story(&start_hex, &end_hex, angle_deg)
}

#[tauri::command]
async fn check_ollama_health(host: String) -> OllamaStatus {
    ollama_health(&host).await
}

#[tauri::command]
async fn extract_brand_palette(
    ollama_host: String,
    model: String,
    target_input: String,
    search_mode: String,
    persona: String,
) -> Result<BrandExtractionResult, String> {
    run_brand_extract(&ollama_host, &model, &target_input, &search_mode, &persona).await
}

#[tauri::command]
fn copy_to_clipboard(text: String) -> Result<(), String> {
    copy_text_with_pbcopy(&text).inspect_err(|reason| {
        log::warn!("copy to clipboard failed: {}", redact(reason));
    })
}

fn copy_text_with_pbcopy(text: &str) -> Result<(), String> {
    let mut child = Command::new("/usr/bin/pbcopy")
        .stdin(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to launch pbcopy: {e}"))?;
    if let Some(stdin) = child.stdin.as_mut() {
        stdin
            .write_all(text.as_bytes())
            .map_err(|e| format!("Failed to write to pbcopy: {e}"))?;
    }
    let status = child
        .wait()
        .map_err(|e| format!("pbcopy wait failed: {e}"))?;
    if !status.success() {
        return Err("pbcopy exited with non-zero status".to_string());
    }
    Ok(())
}

const MAX_PNG_BYTES: usize = 10 * 1024 * 1024;
const PNG_MAGIC: [u8; 8] = *b"\x89PNG\r\n\x1a\n";
const DEFAULT_PNG_STEM: &str = "colordesk-palette";

fn decode_png_data_url(data_url: &str) -> Result<Vec<u8>, String> {
    let b64 = data_url
        .strip_prefix("data:image/png;base64,")
        .unwrap_or(data_url)
        .trim();
    // Base64 carries 3 bytes in 4 characters; refuse an oversized payload before decoding it.
    if b64.len() > MAX_PNG_BYTES / 3 * 4 + 4 {
        return Err("The PNG is larger than 10 MiB".to_string());
    }
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(b64)
        .map_err(|e| format!("Invalid PNG base64: {e}"))?;
    if bytes.len() > MAX_PNG_BYTES {
        return Err("The PNG is larger than 10 MiB".to_string());
    }
    if !bytes.starts_with(&PNG_MAGIC) {
        return Err("The data is not a PNG image".to_string());
    }
    Ok(bytes)
}

/// A safe file name stem from what the UI asked for: letters, digits, `-` and `_` only, so it can
/// never be a path, a hidden file or `..`.
fn png_file_stem(requested: &str) -> String {
    let lower = requested.to_ascii_lowercase();
    let without_ext = lower.strip_suffix(".png").unwrap_or(&lower);
    let stem: String = without_ext
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
        .take(80)
        .collect();
    if stem.is_empty() {
        DEFAULT_PNG_STEM.to_string()
    } else {
        stem
    }
}

/// Writes the PNG into `dir` without ever replacing a file: if the name is taken, `-1`, `-2`, ...
/// is added. `create_new` also refuses to write through a symlink that already has that name.
fn save_png_to_dir(dir: &Path, data_url: &str, filename: &str) -> Result<PathBuf, String> {
    let bytes = decode_png_data_url(data_url)?;
    std::fs::create_dir_all(dir).map_err(|e| format!("Failed to open {}: {e}", dir.display()))?;
    let stem = png_file_stem(filename);
    for attempt in 0..1000 {
        let name = if attempt == 0 {
            format!("{stem}.png")
        } else {
            format!("{stem}-{attempt}.png")
        };
        let path = dir.join(name);
        match std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
        {
            Ok(mut file) => {
                if let Err(e) = file.write_all(&bytes) {
                    drop(file);
                    let _ = std::fs::remove_file(&path);
                    return Err(format!("Failed to write PNG: {e}"));
                }
                return Ok(path);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(format!("Failed to write PNG: {e}")),
        }
    }
    Err(format!("Too many files named {stem} in {}", dir.display()))
}

/// Saves a PNG to the user's Downloads folder and returns the path it was saved to.
#[tauri::command]
fn save_png_to_downloads(
    app: AppHandle,
    data_url: String,
    filename: String,
) -> Result<String, String> {
    let dir = app.path().download_dir().map_err(|e| {
        log::warn!(
            "PNG save failed: no Downloads folder: {}",
            redact(&e.to_string())
        );
        format!("Couldn't find the Downloads folder: {e}")
    })?;
    save_png_to_dir(&dir, &data_url, &filename)
        .map(|path| path.to_string_lossy().to_string())
        .inspect_err(|reason| log::warn!("PNG save failed: {}", redact(reason)))
}

#[tauri::command]
fn set_window_theme(window: WebviewWindow, mode: String) -> Result<(), String> {
    let target = match mode.as_str() {
        "light" => Some(tauri::Theme::Light),
        "dark" => Some(tauri::Theme::Dark),
        _ => None,
    };
    window.set_theme(target).map_err(|e| e.to_string())
}

/// Pins the window (it stays in front and can be moved anywhere) or lets it hide again.
#[tauri::command]
fn set_popover_pinned(state: State<'_, PopoverState>, pinned: bool) {
    state.set_pinned(pinned);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let shortcut = Shortcut::new(Some(Modifiers::SUPER | Modifiers::SHIFT), Code::KeyC);

    tauri::Builder::default()
        .manage(PopoverState::default())
        .manage(StartupIssues::default())
        // First, so that everything after it can log.
        .plugin(log_plugin())
        .plugin(tauri_plugin_positioner::init())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:colormanager.db", db::migrations())
                .build(),
        )
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, triggered, event| {
                    if triggered == &shortcut && event.state() == ShortcutState::Pressed {
                        if let Some(window) = app.get_webview_window("main") {
                            let state = app.state::<PopoverState>();
                            toggle_popover(&window, &state);
                        }
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            pick_screen_color,
            get_startup_issues,
            log_from_ui,
            name_color_offline,
            color_info,
            color_info_batch,
            describe_gradient,
            check_ollama_health,
            extract_brand_palette,
            copy_to_clipboard,
            save_png_to_downloads,
            set_window_theme,
            set_popover_pinned,
        ])
        .setup(move |app| {
            log::info!("ColorDesk Manager {} started", env!("CARGO_PKG_VERSION"));

            #[cfg(target_os = "macos")]
            app.set_activation_policy(ActivationPolicy::Accessory);

            if let Some(issue) = shortcut_issue(app.global_shortcut().register(shortcut)) {
                log::warn!("{}", redact(&issue));
                app.state::<StartupIssues>().push(issue);
            }

            if let Some(window) = app.get_webview_window("main") {
                #[cfg(target_os = "macos")]
                {
                    let _ =
                        apply_vibrancy(&window, NSVisualEffectMaterial::Popover, None, Some(12.0));
                }

                let app_handle = app.handle().clone();
                window.on_window_event(move |event| {
                    if let WindowEvent::Focused(false) = event {
                        let state = app_handle.state::<PopoverState>();
                        if state.should_hide_on_blur(now_ms()) {
                            if let Some(w) = app_handle.get_webview_window("main") {
                                let _ = w.hide();
                            }
                        }
                    }
                });
            }

            let tray_icon = Image::from_bytes(include_bytes!("../icons/tray.png"))?;
            let tray_menu = Menu::with_items(
                app,
                &[
                    &MenuItem::with_id(
                        app,
                        MENU_TOGGLE_ID,
                        "Show/Hide ColorDesk Manager",
                        true,
                        None::<&str>,
                    )?,
                    &PredefinedMenuItem::separator(app)?,
                    &MenuItem::with_id(
                        app,
                        MENU_QUIT_ID,
                        "Quit ColorDesk Manager",
                        true,
                        Some("CmdOrCtrl+Q"),
                    )?,
                ],
            )?;
            TrayIconBuilder::new()
                .icon(tray_icon)
                .menu(&tray_menu)
                // Left click toggles the popover (below); the menu opens on right click.
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match tray_menu_action(event.id().as_ref()) {
                    Some(TrayMenuAction::ToggleWindow) => {
                        if let Some(window) = app.get_webview_window("main") {
                            let state = app.state::<PopoverState>();
                            toggle_popover(&window, &state);
                        }
                    }
                    Some(TrayMenuAction::Quit) => app.exit(0),
                    None => {}
                })
                .on_tray_icon_event(|tray, event| {
                    tauri_plugin_positioner::on_tray_event(tray.app_handle(), &event);
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            let state = app.state::<PopoverState>();
                            toggle_popover(&window, &state);
                        }
                    }
                })
                .build(app)?;

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running ColorDesk Manager");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blur_is_ignored_while_picking() {
        let state = PopoverState::default();
        state.is_picking.store(true, Ordering::SeqCst);
        assert!(!state.should_hide_on_blur(1000));
    }

    #[test]
    fn a_pinned_popover_stays_when_it_loses_focus_and_a_released_one_hides_again() {
        let state = PopoverState::default();
        assert!(!state.is_pinned());
        assert!(state.should_hide_on_blur(10_000));

        state.set_pinned(true);
        assert!(state.is_pinned());
        assert!(!state.should_hide_on_blur(10_000));

        state.set_pinned(false);
        assert!(state.should_hide_on_blur(10_000));
    }

    #[test]
    fn a_pinned_popover_keeps_its_place_when_shown_again() {
        let state = PopoverState::default();
        assert!(state.should_anchor_to_tray());
        state.set_pinned(true);
        assert!(!state.should_anchor_to_tray());
        state.set_pinned(false);
        assert!(state.should_anchor_to_tray());
    }

    #[test]
    fn blur_is_debounced_within_150ms_of_toggle() {
        let state = PopoverState::default();
        state.mark_toggled(1000);
        assert!(!state.should_hide_on_blur(1050));
        assert!(!state.should_hide_on_blur(1149));
        assert!(state.should_hide_on_blur(1150));
    }

    // ---- the picker guard (CBA-014) ----

    fn pick<T: Send + 'static>(
        state: &PopoverState,
        work: impl FnOnce() -> Result<T, String> + Send + 'static,
    ) -> Result<T, String> {
        tauri::async_runtime::block_on(run_guarded_pick(state, work))
    }

    #[test]
    fn is_picking_is_cleared_after_every_kind_of_pick() {
        let state = PopoverState::default();
        assert_eq!(pick(&state, || Ok(Some(1))), Ok(Some(1)));
        assert!(!state.is_picking.load(Ordering::SeqCst), "after a color");
        assert_eq!(pick::<Option<i32>>(&state, || Ok(None)), Ok(None));
        assert!(!state.is_picking.load(Ordering::SeqCst), "after a cancel");
        assert_eq!(
            pick::<i32>(&state, || Err("no permission".into())),
            Err("no permission".into())
        );
        assert!(!state.is_picking.load(Ordering::SeqCst), "after an error");
    }

    #[test]
    fn is_picking_is_cleared_when_the_picker_task_panics() {
        let state = PopoverState::default();
        let result = pick::<i32>(&state, || panic!("sampler crashed"));
        assert!(result.unwrap_err().contains("Picker task failed"));
        assert!(
            !state.is_picking.load(Ordering::SeqCst),
            "is_picking stayed true"
        );
        // The app can pick again, and the popover hides on blur again.
        assert_eq!(pick(&state, || Ok(7)), Ok(7));
        assert!(state.should_hide_on_blur(now_ms() + 10_000));
    }

    #[test]
    fn a_second_pick_is_refused_while_one_is_running_and_does_not_end_the_first() {
        use std::sync::{mpsc, Arc};
        let state = Arc::new(PopoverState::default());
        let (started_tx, started_rx) = mpsc::channel();
        let (release_tx, release_rx) = mpsc::channel::<()>();

        let first = {
            let state = state.clone();
            tauri::async_runtime::spawn(async move {
                run_guarded_pick(&state, move || {
                    started_tx.send(()).unwrap();
                    release_rx.recv().unwrap();
                    Ok(1)
                })
                .await
            })
        };
        started_rx
            .recv_timeout(std::time::Duration::from_secs(5))
            .unwrap();

        let second = pick(&state, || Ok(2));
        assert_eq!(
            second,
            Err("A color pick is already in progress".to_string())
        );
        assert!(
            state.is_picking.load(Ordering::SeqCst),
            "the refused pick ended the first one"
        );
        assert!(
            !state.should_hide_on_blur(now_ms() + 10_000),
            "blur must be ignored during a pick"
        );

        release_tx.send(()).unwrap();
        assert_eq!(tauri::async_runtime::block_on(first).unwrap(), Ok(1));
        assert!(!state.is_picking.load(Ordering::SeqCst));
        assert_eq!(pick(&state, || Ok(3)), Ok(3));
    }

    #[test]
    fn exactly_one_of_many_simultaneous_picks_wins() {
        use std::sync::atomic::AtomicUsize;
        use std::sync::Barrier;
        let state = PopoverState::default();
        let winners = AtomicUsize::new(0);
        let (all_tried, all_counted) = (Barrier::new(16), Barrier::new(16));
        std::thread::scope(|scope| {
            for _ in 0..16 {
                scope.spawn(|| {
                    all_tried.wait();
                    let guard = state.try_begin_pick();
                    if guard.is_some() {
                        winners.fetch_add(1, Ordering::SeqCst);
                    }
                    all_counted.wait(); // hold the winner's guard until everyone has tried
                });
            }
        });
        assert_eq!(winners.load(Ordering::SeqCst), 1);
        assert!(!state.is_picking.load(Ordering::SeqCst));
    }

    // ---- startup and tray (CBA-010, CBA-014) ----

    #[test]
    fn a_failed_shortcut_registration_becomes_a_message_and_a_good_one_does_not() {
        assert_eq!(shortcut_issue::<String>(Ok(())), None);
        let issue = shortcut_issue(Err("already registered")).unwrap();
        assert!(
            issue.contains("Cmd+Shift+C is unavailable (already registered)"),
            "{issue}"
        );
        assert!(issue.contains("menu bar icon still opens"), "{issue}");
    }

    #[test]
    fn startup_issues_are_kept_for_the_window_to_read() {
        let issues = StartupIssues::default();
        assert!(issues.all().is_empty());
        issues.push("first".into());
        issues.push("second".into());
        assert_eq!(issues.all(), ["first", "second"]);
        assert_eq!(
            issues.all(),
            ["first", "second"],
            "reading does not clear them"
        );
    }

    #[test]
    fn tray_menu_items_map_to_their_actions() {
        assert_eq!(tray_menu_action("quit"), Some(TrayMenuAction::Quit));
        assert_eq!(
            tray_menu_action("toggle"),
            Some(TrayMenuAction::ToggleWindow)
        );
        assert_eq!(tray_menu_action("anything-else"), None);
        assert_eq!(tray_menu_action(""), None);
    }

    // ---- saving PNGs (CBA-024) ----

    struct TempDir(PathBuf);

    impl TempDir {
        fn new() -> Self {
            static NEXT: AtomicU64 = AtomicU64::new(0);
            let dir = std::env::temp_dir().join(format!(
                "colordesk-png-{}-{}-{}",
                std::process::id(),
                now_ms(),
                NEXT.fetch_add(1, Ordering::SeqCst)
            ));
            std::fs::create_dir_all(&dir).unwrap();
            TempDir(dir)
        }

        fn files(&self) -> Vec<String> {
            let mut names: Vec<_> = std::fs::read_dir(&self.0)
                .unwrap()
                .map(|entry| entry.unwrap().file_name().to_string_lossy().to_string())
                .collect();
            names.sort();
            names
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            std::fs::remove_dir_all(&self.0).ok();
        }
    }

    /// A data URL for a PNG-looking payload: the 8 magic bytes plus `extra` filler bytes.
    fn png_url(extra: usize) -> String {
        let mut bytes = PNG_MAGIC.to_vec();
        bytes.extend(std::iter::repeat_n(7u8, extra));
        format!(
            "data:image/png;base64,{}",
            base64::engine::general_purpose::STANDARD.encode(bytes)
        )
    }

    #[test]
    fn saves_the_png_into_the_directory_and_returns_the_path() {
        let dir = TempDir::new();
        let path = save_png_to_dir(&dir.0, &png_url(4), "card.png").unwrap();
        assert_eq!(path, dir.0.join("card.png"));
        assert_eq!(std::fs::read(&path).unwrap().len(), 12);
    }

    #[test]
    fn saving_the_same_name_again_keeps_every_file() {
        let dir = TempDir::new();
        let first = save_png_to_dir(&dir.0, &png_url(1), "card.png").unwrap();
        let second = save_png_to_dir(&dir.0, &png_url(2), "card.png").unwrap();
        let third = save_png_to_dir(&dir.0, &png_url(3), "card.png").unwrap();

        assert_eq!(dir.files(), ["card-1.png", "card-2.png", "card.png"]);
        assert_eq!(
            [first, second, third].map(|p| std::fs::read(p).unwrap().len()),
            [9, 10, 11]
        );
    }

    #[test]
    fn a_file_the_user_already_has_is_never_replaced() {
        let dir = TempDir::new();
        std::fs::write(dir.0.join("colordesk-palette.png"), b"precious").unwrap();
        let path = save_png_to_dir(&dir.0, &png_url(0), "colordesk-palette.png").unwrap();
        assert_eq!(path, dir.0.join("colordesk-palette-1.png"));
        assert_eq!(
            std::fs::read(dir.0.join("colordesk-palette.png")).unwrap(),
            b"precious"
        );
    }

    #[test]
    fn a_symlink_with_the_chosen_name_is_not_written_through() {
        let dir = TempDir::new();
        let target = dir.0.join("target.txt");
        std::fs::write(&target, b"untouched").unwrap();
        std::os::unix::fs::symlink(&target, dir.0.join("card.png")).unwrap();

        let path = save_png_to_dir(&dir.0, &png_url(0), "card.png").unwrap();
        assert_eq!(path, dir.0.join("card-1.png"));
        assert_eq!(std::fs::read(&target).unwrap(), b"untouched");
    }

    #[test]
    fn file_names_cannot_escape_the_directory_or_hide() {
        let cases = [
            ("../../etc/passwd", "etcpasswd.png"),
            ("..", "colordesk-palette.png"),
            (".bashrc", "bashrc.png"),
            ("", "colordesk-palette.png"),
            ("My Palette.PNG", "mypalette.png"),
            ("a/b\\c.png", "abc.png"),
            ("ñandú", "and.png"),
        ];
        for (requested, expected) in cases {
            let dir = TempDir::new(); // a fresh directory per case, so names cannot collide
            let path = save_png_to_dir(&dir.0, &png_url(0), requested).unwrap();
            assert_eq!(path.parent().unwrap(), dir.0, "{requested:?}");
            assert_eq!(
                path.file_name().unwrap().to_string_lossy(),
                expected,
                "{requested:?}"
            );
        }
        let dir = TempDir::new();
        let long = save_png_to_dir(&dir.0, &png_url(0), &"x".repeat(500)).unwrap();
        assert_eq!(
            long.file_name().unwrap().len(),
            84,
            "80 characters plus .png"
        );
    }

    #[test]
    fn data_that_is_not_a_png_is_rejected_and_nothing_is_written() {
        let dir = TempDir::new();
        let bad = [
            "data:image/png;base64,aGVsbG8=".to_string(), // "hello"
            "data:image/png;base64,iVBORw0KGg==".to_string(), // 7 of the 8 magic bytes
            "data:image/png;base64,%%%not-base64%%%".to_string(),
            String::new(),
        ];
        for url in bad {
            assert!(save_png_to_dir(&dir.0, &url, "x.png").is_err(), "{url}");
        }
        assert!(dir.files().is_empty(), "{:?}", dir.files());
    }

    #[test]
    fn the_size_limit_is_ten_mebibytes_decoded() {
        let dir = TempDir::new();
        let exactly = png_url(MAX_PNG_BYTES - PNG_MAGIC.len());
        assert!(save_png_to_dir(&dir.0, &exactly, "limit.png").is_ok());

        let one_over = png_url(MAX_PNG_BYTES - PNG_MAGIC.len() + 1);
        let err = save_png_to_dir(&dir.0, &one_over, "over.png").unwrap_err();
        assert!(err.contains("larger than 10 MiB"), "{err}");

        // A huge payload is refused from its length alone. It is not even valid base64, so the
        // size message can only come from the check made before decoding.
        let huge = format!("data:image/png;base64,{}", "%".repeat(40 * 1024 * 1024));
        assert!(save_png_to_dir(&dir.0, &huge, "huge.png")
            .unwrap_err()
            .contains("larger than 10 MiB"));
        assert_eq!(dir.files(), ["limit.png"]);
    }

    #[test]
    fn a_missing_directory_is_created() {
        let dir = TempDir::new();
        let nested = dir.0.join("Downloads");
        let path = save_png_to_dir(&nested, &png_url(0), "card.png").unwrap();
        assert!(path.exists());
    }

    #[test]
    fn decodes_png_data_url_payload() {
        let bytes = decode_png_data_url("data:image/png;base64,iVBORw0KGgo=").unwrap();
        assert_eq!(&bytes[0..4], b"\x89PNG");
    }

    // ---- the clipboard (macOS) ----

    #[cfg(target_os = "macos")]
    fn clipboard_text() -> String {
        let output = Command::new("/usr/bin/pbpaste").output().unwrap();
        String::from_utf8_lossy(&output.stdout).into_owned()
    }

    /// Opt-in because it overwrites whatever is on the clipboard (the text is put back afterwards).
    /// Run with `cargo test -- --ignored copy_to_clipboard`.
    #[cfg(target_os = "macos")]
    #[test]
    #[ignore = "overwrites the system clipboard; run with --ignored"]
    fn copy_to_clipboard_round_trips_through_pbpaste() {
        let before = clipboard_text();
        let text = "ColorDesk Manager: #00A389 \u{2713} oklch(64% 0.12 180)\nsecond line";
        let copied = copy_to_clipboard(text.to_string());
        let pasted = clipboard_text();
        copy_to_clipboard(before).ok();
        copied.unwrap();
        assert_eq!(pasted, text);
    }

    // ---- the log (CBA-016) ----

    #[test]
    fn a_failed_pick_leaves_a_log_line_without_the_url_details() {
        use crate::logging::test_log;
        use tauri_plugin_log::log::Level;
        test_log::capture();
        let state = PopoverState::default();
        let result = pick::<i32>(&state, || {
            Err("marker-pick-1 sampler failed, see https://help.example/errors/42?session=SECRET-PICK".into())
        });
        assert!(result.is_err());

        let lines = test_log::lines_containing("marker-pick-1");
        assert_eq!(lines.len(), 1);
        assert_eq!(lines[0].0, Level::Warn);
        assert_eq!(
            lines[0].1,
            "color pick failed: marker-pick-1 sampler failed, see help.example"
        );
        assert!(test_log::lines_containing("SECRET-PICK").is_empty());
    }

    #[test]
    fn a_crashed_picker_task_is_an_error_line_and_a_refused_pick_is_a_warning() {
        use crate::logging::test_log;
        use tauri_plugin_log::log::Level;
        test_log::capture();
        let state = PopoverState::default();
        let before = test_log::lines_containing("color pick task failed").len();
        let _ = pick::<i32>(&state, || panic!("marker-pick-crash"));
        // Other tests run in the same process and may log the same message, so look for growth.
        let after = test_log::lines_containing("color pick task failed");
        assert!(after.len() > before, "the crash was not logged");
        assert!(after.iter().all(|(level, _)| *level == Level::Error));

        let held = state.try_begin_pick().unwrap();
        let refused_before = test_log::lines_containing("color pick refused").len();
        assert!(pick(&state, || Ok(1)).is_err());
        drop(held);
        let refused = test_log::lines_containing("color pick refused");
        assert!(refused.len() > refused_before, "the refusal was not logged");
        assert!(refused.iter().all(|(level, _)| *level == Level::Warn));
    }

    #[test]
    fn a_pick_that_works_logs_no_failure() {
        use crate::logging::test_log;
        test_log::capture();
        let state = PopoverState::default();
        assert_eq!(pick(&state, || Ok("marker-pick-ok")), Ok("marker-pick-ok"));
        assert!(test_log::lines_containing("marker-pick-ok").is_empty());
    }
}
