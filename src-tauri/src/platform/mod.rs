use serde::{Deserialize, Serialize};

#[cfg(target_os = "macos")]
pub mod macos;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PickedColor {
    pub hex: String,
    pub srgb: [f64; 3],
    pub display_p3: [f64; 3],
    pub oklch: [f64; 3],
    pub oklch_css: String,
    pub display_p3_css: String,
    pub is_wide_gamut: bool,
    pub source_app: Option<String>,
    pub bundle_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppContext {
    pub app_name: Option<String>,
    pub bundle_id: Option<String>,
}

pub trait ScreenPicker: Send + Sync {
    fn pick_color(&self, app_handle: &tauri::AppHandle) -> Result<Option<PickedColor>, String>;
    fn has_screen_recording_permission(&self) -> bool;
}

pub trait ContextReader: Send + Sync {
    fn active_app_context(&self) -> AppContext;
}

#[cfg(target_os = "macos")]
pub fn current_platform() -> macos::MacOsPlatform {
    macos::MacOsPlatform
}
