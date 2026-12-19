//! What the app writes to its log, and how it keeps that safe to share.
//!
//! The log file is something people are asked to send with a problem report, so a message names a
//! command or a host and never carries a full URL, a path under a person's home folder, or text they
//! typed. Everything that reaches the log from outside this module goes through [`redact`].

use regex::Regex;
use tauri_plugin_log::log;

const MAX_MESSAGE_CHARS: usize = 300;

/// The text made safe to log: a URL becomes just its host, a path under `/Users/<name>` becomes `~`,
/// line breaks and other control characters become single spaces, and the result is cut to 300 characters.
pub fn redact(text: &str) -> String {
    let url = Regex::new(
        r#"(?i)\bhttps?://([^/\s?#@"'<>)\]]*@)?([^/\s?#:"'<>)\]]+)(:\d+)?[^\s"'<>)\]]*"#,
    )
    .unwrap();
    let home = Regex::new(r"/Users/[^/\s]+").unwrap();
    // Punctuation after a URL ("... https://a.test/x: timed out") belongs to the sentence, not the URL.
    let hosted = url.replace_all(text, |caps: &regex::Captures| {
        let whole = &caps[0];
        let kept = whole.trim_end_matches(|c: char| ".,;:!?".contains(c));
        format!("{}{}", caps[2].trim_end_matches('.'), &whole[kept.len()..])
    });
    let homeless = home.replace_all(&hosted, "~");
    let single_line: String = homeless
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();
    let collapsed = single_line.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.chars().count() > MAX_MESSAGE_CHARS {
        let cut: String = collapsed.chars().take(MAX_MESSAGE_CHARS).collect();
        format!("{cut}...")
    } else {
        collapsed
    }
}

/// The host of a URL for a log line, or a fixed word when it cannot be read.
pub fn host_of(url: &str) -> String {
    reqwest::Url::parse(url)
        .ok()
        .and_then(|parsed| parsed.host_str().map(str::to_string))
        .unwrap_or_else(|| "unknown-host".to_string())
}

fn clean_scope(scope: &str) -> String {
    let cleaned: String = scope
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
        .take(40)
        .collect();
    if cleaned.is_empty() {
        "ui".to_string()
    } else {
        cleaned
    }
}

/// Writes a message from the window to the log. An unknown level is a warning.
pub fn log_ui_event(level: &str, scope: &str, message: &str) {
    let level = match level {
        "error" => log::Level::Error,
        "info" => log::Level::Info,
        _ => log::Level::Warn,
    };
    log::log!(target: "ui", level, "{}: {}", clean_scope(scope), redact(message));
}

/// Lets the window put a failure in the log.
#[tauri::command]
pub fn log_from_ui(level: String, scope: String, message: String) {
    log_ui_event(&level, &scope, &message);
}

#[cfg(test)]
pub mod test_log {
    //! A logger that keeps what was logged, so a test can check that a failure left a line and that the
    //! line is safe. The logger is global to the test process, so tests look for their own marker.
    use std::sync::{Mutex, Once};
    use tauri_plugin_log::log::{self, Level, Log, Metadata, Record};

    static RECORDS: Mutex<Vec<(Level, String)>> = Mutex::new(Vec::new());
    static START: Once = Once::new();

    struct Capture;

    impl Log for Capture {
        fn enabled(&self, _: &Metadata) -> bool {
            true
        }

        fn log(&self, record: &Record) {
            RECORDS
                .lock()
                .unwrap()
                .push((record.level(), record.args().to_string()));
        }

        fn flush(&self) {}
    }

    /// Starts capturing (once per process).
    pub fn capture() {
        START.call_once(|| {
            log::set_logger(&Capture).ok();
            log::set_max_level(log::LevelFilter::Trace);
        });
    }

    /// Everything captured so far that contains `marker`.
    pub fn lines_containing(marker: &str) -> Vec<(Level, String)> {
        RECORDS
            .lock()
            .unwrap()
            .iter()
            .filter(|(_, message)| message.contains(marker))
            .cloned()
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri_plugin_log::log::Level;

    #[test]
    fn a_url_is_reduced_to_its_host() {
        assert_eq!(
            redact("Couldn't fetch https://evil.example/a/b?token=SECRET#x: timed out"),
            "Couldn't fetch evil.example: timed out"
        );
        assert_eq!(redact("http://user:pw@host.test:8080/path"), "host.test");
        assert_eq!(
            redact("see (https://a.test/x) and https://b.test/y?z=1"),
            "see (a.test) and b.test"
        );
        assert_eq!(redact("HTTPS://UPPER.test/PATH"), "UPPER.test");
        assert_eq!(
            redact("error sending request for url (http://127.0.0.1:1/api/generate)"),
            "error sending request for url (127.0.0.1)"
        );
    }

    #[test]
    fn a_home_folder_path_is_shortened() {
        assert_eq!(
            redact("Failed to open /Users/alice/Downloads: denied"),
            "Failed to open ~/Downloads: denied"
        );
        assert_eq!(redact("/Users/bob"), "~");
    }

    #[test]
    fn line_breaks_and_control_characters_cannot_forge_a_second_log_line() {
        assert_eq!(
            redact("first\n[2026-01-01][INFO] fake\r\nline\t\u{7}end"),
            "first [2026-01-01][INFO] fake line end"
        );
    }

    #[test]
    fn a_long_message_is_cut() {
        let long = "x".repeat(1000);
        let out = redact(&long);
        assert_eq!(out.chars().count(), 303);
        assert!(out.ends_with("..."));
        assert_eq!(redact(&"y".repeat(300)), "y".repeat(300));
    }

    #[test]
    fn plain_text_is_unchanged_and_empty_stays_empty() {
        assert_eq!(
            redact("A color pick is already in progress"),
            "A color pick is already in progress"
        );
        assert_eq!(redact(""), "");
    }

    #[test]
    fn host_of_gives_only_the_host() {
        assert_eq!(
            host_of("https://example.com/secret/path?q=1"),
            "example.com"
        );
        assert_eq!(host_of("http://127.0.0.1:11434/api"), "127.0.0.1");
        assert_eq!(host_of("not a url"), "unknown-host");
    }

    #[test]
    fn the_window_can_log_at_each_level_and_what_it_logs_is_redacted() {
        test_log::capture();
        log_ui_event(
            "error",
            "scope-a",
            "marker-ui-1 failed at https://host-a.test/path?token=1",
        );
        log_ui_event("info", "scope-a", "marker-ui-2 fine");
        log_ui_event("whatever", "scope-a", "marker-ui-3 odd level");

        let one = test_log::lines_containing("marker-ui-1");
        assert_eq!(one.len(), 1);
        assert_eq!(one[0].0, Level::Error);
        assert_eq!(one[0].1, "scope-a: marker-ui-1 failed at host-a.test");
        assert_eq!(test_log::lines_containing("marker-ui-2")[0].0, Level::Info);
        assert_eq!(test_log::lines_containing("marker-ui-3")[0].0, Level::Warn);
    }

    #[test]
    fn the_scope_is_kept_to_a_short_safe_word() {
        test_log::capture();
        log_ui_event("warn", "bad scope!\n[INFO] forged", "marker-scope");
        assert_eq!(
            test_log::lines_containing("marker-scope")[0].1,
            "badscopeINFOforged: marker-scope"
        );
        log_ui_event("warn", "", "marker-scope-empty");
        assert_eq!(
            test_log::lines_containing("marker-scope-empty")[0].1,
            "ui: marker-scope-empty"
        );
    }
}
