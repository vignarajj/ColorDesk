use std::sync::mpsc;
use std::time::Duration;

use block2::RcBlock;
use objc2_app_kit::{NSColor, NSColorSampler, NSColorSpace, NSWorkspace};
use objc2_foundation::MainThreadMarker;

use super::{AppContext, ContextReader, PickedColor, ScreenPicker};
use crate::color::{format_display_p3_css, format_oklch_css, srgb_to_display_p3, srgb_to_oklch};

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGPreflightScreenCaptureAccess() -> bool;
}

pub struct MacOsPlatform;

/// Build the picked color from the sampled components (`None` when AppKit could not convert).
/// Display-P3 is the sampler's own value when available; otherwise it is derived from the
/// clamped sRGB value rather than copied from it, because the two spaces have different numbers.
fn picked_color_from_components(
    srgb: Option<[f64; 3]>,
    p3: Option<[f64; 3]>,
    context: &AppContext,
) -> Result<PickedColor, String> {
    let [sr, sg, sb] =
        srgb.ok_or_else(|| "Could not convert the sampled color to sRGB".to_string())?;

    // Wide gamut if the sample falls outside [0, 1] sRGB
    let in_srgb_range = |v: f64| (-0.001..=1.001).contains(&v);
    let is_wide_gamut = !(in_srgb_range(sr) && in_srgb_range(sg) && in_srgb_range(sb));

    let cr = sr.clamp(0.0, 1.0);
    let cg = sg.clamp(0.0, 1.0);
    let cb = sb.clamp(0.0, 1.0);
    let hex = format!(
        "#{:02X}{:02X}{:02X}",
        (cr * 255.0).round() as u8,
        (cg * 255.0).round() as u8,
        (cb * 255.0).round() as u8
    );
    let oklch = srgb_to_oklch(cr, cg, cb);
    let display_p3 = p3.unwrap_or_else(|| srgb_to_display_p3(cr, cg, cb));

    Ok(PickedColor {
        hex,
        srgb: [cr, cg, cb],
        display_p3,
        oklch,
        oklch_css: format_oklch_css(oklch),
        display_p3_css: format_display_p3_css(display_p3),
        is_wide_gamut,
        source_app: context.app_name.clone(),
        bundle_id: context.bundle_id.clone(),
    })
}

/// Whether the front app is this one: by its bundle id when installed, or by its process when it runs
/// from a build folder and has no bundle id (which would otherwise show as the app's own file name).
fn is_own_app(bundle_id: Option<&str>, pid: i32, own_pid: u32) -> bool {
    bundle_id == Some("com.vignarajj.colordeskmanager") || u32::try_from(pid) == Ok(own_pid)
}

impl ContextReader for MacOsPlatform {
    fn active_app_context(&self) -> AppContext {
        let workspace = NSWorkspace::sharedWorkspace();
        let Some(app) = workspace.frontmostApplication() else {
            return AppContext {
                app_name: None,
                bundle_id: None,
            };
        };
        let app_name = app.localizedName().map(|s| s.to_string());
        let bundle_id = app.bundleIdentifier().map(|s| s.to_string());
        if is_own_app(
            bundle_id.as_deref(),
            app.processIdentifier(),
            std::process::id(),
        ) {
            return AppContext {
                app_name: None,
                bundle_id: None,
            };
        }
        AppContext {
            app_name,
            bundle_id,
        }
    }
}

impl ScreenPicker for MacOsPlatform {
    fn has_screen_recording_permission(&self) -> bool {
        unsafe { CGPreflightScreenCaptureAccess() }
    }

    fn pick_color(&self, app_handle: &tauri::AppHandle) -> Result<Option<PickedColor>, String> {
        let context = self.active_app_context();
        let (tx, rx) = mpsc::channel::<Result<Option<PickedColor>, String>>();
        let handle = app_handle.clone();

        app_handle
            .run_on_main_thread(move || {
                let Some(_mtm) = MainThreadMarker::new() else {
                    let _ = tx.send(Err("Color sampler must run on the main thread".to_string()));
                    return;
                };

                let sampler = NSColorSampler::new();
                let ctx_clone = context.clone();
                let block = RcBlock::new(move |selected: *mut NSColor| {
                    if selected.is_null() {
                        let _ = tx.send(Ok(None));
                        return;
                    }
                    let color = unsafe { &*selected };
                    let srgb_space = NSColorSpace::sRGBColorSpace();
                    let p3_space = NSColorSpace::displayP3ColorSpace();

                    let srgb_color = color.colorUsingColorSpace(&srgb_space);
                    let p3_color = color.colorUsingColorSpace(&p3_space);

                    let components =
                        |c: &NSColor| [c.redComponent(), c.greenComponent(), c.blueComponent()];
                    let srgb = srgb_color.as_deref().map(components);
                    let p3 = p3_color.as_deref().map(components);

                    let _ = tx.send(picked_color_from_components(srgb, p3, &ctx_clone).map(Some));
                });

                unsafe {
                    sampler.showSamplerWithSelectionHandler(&block);
                }
                let _ = handle;
            })
            .map_err(|e| format!("Failed to dispatch NSColorSampler to main thread: {e}"))?;

        rx.recv_timeout(Duration::from_secs(60))
            .map_err(|_| "Color picker timed out".to_string())?
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn this_app_is_recognised_by_its_bundle_id_or_by_its_process() {
        // An installed app has the bundle id.
        assert!(is_own_app(Some("com.vignarajj.colordeskmanager"), 10, 99));
        // A binary run from a build folder has no bundle id, but it is this process.
        assert!(is_own_app(None, 99, 99));
        // Another app is neither.
        assert!(!is_own_app(Some("com.figma.Desktop"), 10, 99));
        assert!(!is_own_app(None, 10, 99));
    }

    fn context() -> AppContext {
        AppContext {
            app_name: Some("Figma".to_string()),
            bundle_id: Some("com.figma.Desktop".to_string()),
        }
    }

    #[test]
    fn a_failed_srgb_conversion_is_an_error_not_black() {
        let result = picked_color_from_components(None, Some([0.5, 0.5, 0.5]), &context());
        assert!(result.is_err());
    }

    #[test]
    fn in_gamut_sample_keeps_the_samplers_display_p3_and_formats_css() {
        let srgb = [0.0, 163.0 / 255.0, 137.0 / 255.0];
        let p3 = [0.2828, 0.6295, 0.5413];
        let picked = picked_color_from_components(Some(srgb), Some(p3), &context()).unwrap();
        assert_eq!(picked.hex, "#00A389");
        assert!(!picked.is_wide_gamut);
        assert_eq!(picked.display_p3, p3);
        assert_eq!(
            picked.display_p3_css,
            "color(display-p3 0.2828 0.6295 0.5413)"
        );
        assert!(picked.oklch_css.starts_with("oklch(") && picked.oklch_css.ends_with(')'));
        assert_eq!(picked.source_app.as_deref(), Some("Figma"));
        assert_eq!(picked.bundle_id.as_deref(), Some("com.figma.Desktop"));
    }

    #[test]
    fn out_of_range_sample_is_flagged_wide_gamut_and_clamped() {
        let picked =
            picked_color_from_components(Some([1.2, -0.1, 0.5]), Some([1.0, 0.0, 0.5]), &context())
                .unwrap();
        assert!(picked.is_wide_gamut);
        assert_eq!(picked.srgb, [1.0, 0.0, 0.5]);
        assert_eq!(picked.hex, "#FF0080");
        assert_eq!(picked.display_p3, [1.0, 0.0, 0.5]);
    }

    #[test]
    fn tiny_overshoot_within_tolerance_is_not_wide_gamut() {
        let picked =
            picked_color_from_components(Some([1.0005, -0.0005, 0.5]), None, &context()).unwrap();
        assert!(!picked.is_wide_gamut);
        assert_eq!(picked.srgb, [1.0, 0.0, 0.5]);
    }

    #[test]
    fn missing_display_p3_is_derived_from_srgb_not_copied() {
        let picked = picked_color_from_components(Some([1.0, 0.0, 0.0]), None, &context()).unwrap();
        // sRGB red is not [1, 0, 0] in Display-P3.
        assert_eq!(
            picked.display_p3_css,
            "color(display-p3 0.9175 0.2003 0.1386)"
        );
        assert_ne!(picked.display_p3, [1.0, 0.0, 0.0]);
    }
}
