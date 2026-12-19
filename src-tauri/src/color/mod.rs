pub mod gradient;
pub mod naming;

use palette::encoding::DisplayP3;
use palette::rgb::Rgb;
use palette::{FromColor, IntoColor, Oklch, Srgb};
use serde::Serialize;

/// Convert clamped [0.0, 1.0] sRGB to [L (0..100), C (0..0.4), H (0..360)].
pub fn srgb_to_oklch(r: f64, g: f64, b: f64) -> [f64; 3] {
    let srgb = Srgb::new(r as f32, g as f32, b as f32);
    let oklch = Oklch::from_color(srgb);
    let hue = oklch.hue.into_positive_degrees() as f64;
    [
        (oklch.l as f64 * 100.0 * 100.0).round() / 100.0,
        (oklch.chroma as f64 * 1000.0).round() / 1000.0,
        (hue * 10.0).round() / 10.0,
    ]
}

pub fn hex_to_srgb(hex: &str) -> Result<[f64; 3], String> {
    let cleaned = hex.trim().trim_start_matches('#');
    // ASCII hex digits only, so the byte slices below always fall on character boundaries.
    if cleaned.len() != 6 || !cleaned.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(format!("Invalid hex color: {hex}"));
    }
    let r = u8::from_str_radix(&cleaned[0..2], 16).map_err(|e| e.to_string())?;
    let g = u8::from_str_radix(&cleaned[2..4], 16).map_err(|e| e.to_string())?;
    let b = u8::from_str_radix(&cleaned[4..6], 16).map_err(|e| e.to_string())?;
    Ok([r as f64 / 255.0, g as f64 / 255.0, b as f64 / 255.0])
}

/// Convert sRGB in [0.0, 1.0] to Display-P3 coordinates (unclamped).
pub fn srgb_to_display_p3(r: f64, g: f64, b: f64) -> [f64; 3] {
    let srgb = Srgb::new(r as f32, g as f32, b as f32);
    let p3: Rgb<DisplayP3, f32> = srgb.into_color();
    [p3.red as f64, p3.green as f64, p3.blue as f64]
}

/// CSS `oklch()` text for [L (0..100), C, H], in the form shown across the app.
pub fn format_oklch_css(oklch: [f64; 3]) -> String {
    // Hue is undefined for neutral colors and unstable in floating point; show 0 once chroma prints as 0.00.
    let hue = if oklch[1] < 0.005 { 0.0 } else { oklch[2] };
    format!("oklch({:.0}% {:.2} {:.0})", oklch[0], oklch[1], hue)
}

/// CSS `color(display-p3 ...)` text; components are clamped to [0, 1] for display.
pub fn format_display_p3_css(p3: [f64; 3]) -> String {
    let c = |v: f64| v.clamp(0.0, 1.0);
    format!(
        "color(display-p3 {:.4} {:.4} {:.4})",
        c(p3[0]),
        c(p3[1]),
        c(p3[2])
    )
}

/// Every representation of one sRGB hex color the app stores or copies.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ColorInfo {
    pub hex: String,
    pub oklch: [f64; 3],
    pub oklch_css: String,
    pub display_p3: [f64; 3],
    pub display_p3_css: String,
}

/// One entry of a batch lookup: either the converted color or why the input was rejected.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ColorInfoItem {
    pub hex: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub info: Option<ColorInfo>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// Derive OKLCH and Display-P3 from a `#RRGGBB` hex, which is always inside the sRGB gamut.
pub fn color_info(hex: &str) -> Result<ColorInfo, String> {
    let [r, g, b] = hex_to_srgb(hex)?;
    let oklch = srgb_to_oklch(r, g, b);
    let display_p3 = srgb_to_display_p3(r, g, b);
    Ok(ColorInfo {
        hex: format!(
            "#{:02X}{:02X}{:02X}",
            (r * 255.0).round() as u8,
            (g * 255.0).round() as u8,
            (b * 255.0).round() as u8
        ),
        oklch,
        oklch_css: format_oklch_css(oklch),
        display_p3,
        display_p3_css: format_display_p3_css(display_p3),
    })
}

pub fn color_info_batch(hexes: &[String]) -> Vec<ColorInfoItem> {
    hexes
        .iter()
        .map(|hex| match color_info(hex) {
            Ok(info) => ColorInfoItem {
                hex: hex.clone(),
                info: Some(info),
                error: None,
            },
            Err(error) => ColorInfoItem {
                hex: hex.clone(),
                info: None,
                error: Some(error),
            },
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_persian_green_hex_to_oklch() {
        let [r, g, b] = hex_to_srgb("#00A389").unwrap();
        let [l, c, h] = srgb_to_oklch(r, g, b);
        assert!((l - 64.0).abs() < 4.0, "unexpected L: {l}");
        assert!(c > 0.10, "unexpected C: {c}");
        assert!(h > 160.0 && h < 195.0, "unexpected H: {h}");
    }

    #[test]
    fn hex_to_srgb_accepts_valid_hex_in_common_spellings() {
        let expected = hex_to_srgb("#00A389").unwrap();
        assert_eq!(hex_to_srgb("00a389").unwrap(), expected);
        assert_eq!(hex_to_srgb("  #00A389  ").unwrap(), expected);
        assert_eq!(hex_to_srgb("#FFFFFF").unwrap(), [1.0, 1.0, 1.0]);
        assert_eq!(hex_to_srgb("#000000").unwrap(), [0.0, 0.0, 0.0]);
    }

    #[test]
    fn hex_to_srgb_rejects_wrong_length_and_non_hex_digits() {
        for bad in ["", "#", "#12", "#00A3890", "GGGGGG", "#00A38Z", "12 456"] {
            assert!(hex_to_srgb(bad).is_err(), "expected Err for {bad:?}");
        }
    }

    fn close(actual: [f64; 3], expected: [f64; 3], tolerance: f64) {
        for i in 0..3 {
            assert!(
                (actual[i] - expected[i]).abs() <= tolerance,
                "component {i}: {actual:?} vs {expected:?}"
            );
        }
    }

    #[test]
    fn display_p3_matches_reference_values_for_the_srgb_primaries() {
        // Reference sRGB to Display-P3 values (CSS Color 4 / colorjs.io), to 4 decimals.
        close(
            srgb_to_display_p3(1.0, 0.0, 0.0),
            [0.9175, 0.2003, 0.1386],
            0.0001,
        );
        close(
            srgb_to_display_p3(0.0, 1.0, 0.0),
            [0.4584, 0.9853, 0.2983],
            0.0001,
        );
        close(
            srgb_to_display_p3(0.0, 0.0, 1.0),
            [0.0, 0.0, 0.9596],
            0.0001,
        );
        close(srgb_to_display_p3(1.0, 1.0, 1.0), [1.0, 1.0, 1.0], 0.0001);
        close(srgb_to_display_p3(0.0, 0.0, 0.0), [0.0, 0.0, 0.0], 0.0001);
    }

    #[test]
    fn color_info_formats_css_text_for_known_colors() {
        let red = color_info("#ff0000").unwrap();
        assert_eq!(red.hex, "#FF0000");
        assert_eq!(red.display_p3_css, "color(display-p3 0.9175 0.2003 0.1386)");
        assert_eq!(
            color_info("#FFFFFF").unwrap().display_p3_css,
            "color(display-p3 1.0000 1.0000 1.0000)"
        );
        assert_eq!(
            color_info("#000000").unwrap().display_p3_css,
            "color(display-p3 0.0000 0.0000 0.0000)"
        );
        assert_eq!(
            color_info("#FFFFFF").unwrap().oklch_css,
            "oklch(100% 0.00 0)"
        );
        assert_eq!(color_info("#000000").unwrap().oklch_css, "oklch(0% 0.00 0)");
    }

    #[test]
    fn color_info_normalizes_the_hex_and_keeps_css_consistent_with_the_numbers() {
        for input in ["00a389", " #00A389 ", "#00a389"] {
            let info = color_info(input).unwrap();
            assert_eq!(info.hex, "#00A389");
            assert_eq!(
                info.oklch_css,
                format!(
                    "oklch({:.0}% {:.2} {:.0})",
                    info.oklch[0], info.oklch[1], info.oklch[2]
                )
            );
            assert!(
                info.oklch[2] > 160.0 && info.oklch[2] < 195.0,
                "hue {:?}",
                info.oklch
            );
            assert!(info.display_p3.iter().all(|v| (0.0..=1.0).contains(v)));
        }
        // A neutral gray has no chroma and the same P3 value on every channel.
        let gray = color_info("#808080").unwrap();
        assert!(gray.oklch[1] < 0.001, "{:?}", gray.oklch);
        assert!((gray.display_p3[0] - gray.display_p3[1]).abs() < 0.0001);
        assert!((gray.display_p3[1] - gray.display_p3[2]).abs() < 0.0001);
    }

    #[test]
    fn display_p3_css_clamps_out_of_range_components() {
        assert_eq!(
            format_display_p3_css([1.2, -0.05, 0.5]),
            "color(display-p3 1.0000 0.0000 0.5000)"
        );
    }

    #[test]
    fn color_info_rejects_bad_input_and_batch_reports_each_item() {
        assert!(color_info("€€").is_err());
        assert!(color_info("#12").is_err());
        let items = color_info_batch(&[
            "#00A389".to_string(),
            "€€".to_string(),
            "zzzzzz".to_string(),
        ]);
        assert_eq!(items.len(), 3);
        assert_eq!(items[0].info.as_ref().unwrap().hex, "#00A389");
        assert!(items[0].error.is_none());
        for bad in &items[1..] {
            assert!(bad.info.is_none());
            assert!(bad.error.as_ref().unwrap().contains("Invalid hex color"));
        }
        let json = serde_json::to_value(&items).unwrap();
        assert!(json[0].get("error").is_none() && json[0].get("info").is_some());
        assert!(json[1].get("info").is_none() && json[1].get("error").is_some());
        assert!(json[0]["info"]["displayP3Css"].is_string());
        assert!(json[0]["info"]["oklchCss"].is_string());
    }

    #[test]
    fn hex_to_srgb_rejects_multibyte_input_without_panicking() {
        // Each of these is exactly 6 bytes after trimming, so the length check passes;
        // the byte slices used to land inside a multibyte character and panic.
        for bad in ["€€", "aa€a", "a€aa", "ééé", "日本", "#€€"] {
            assert!(hex_to_srgb(bad).is_err(), "expected Err for {bad:?}");
        }
    }

    #[test]
    fn oklch_matches_the_vectors_shared_with_typescript() {
        #[derive(serde::Deserialize)]
        struct Vector {
            hex: String,
            l: f64,
            c: f64,
            h: f64,
        }
        // The front end's OKLCH is checked against this same file (src/lib/oklch.test.ts).
        let vectors: Vec<Vector> =
            serde_json::from_str(include_str!("../../../src/lib/oklch-vectors.json")).unwrap();
        assert!(vectors.len() >= 20);
        for v in vectors {
            let [r, g, b] = hex_to_srgb(&v.hex).unwrap();
            let [l, c, h] = srgb_to_oklch(r, g, b);
            assert!((l - v.l).abs() < 1e-9, "{}: L {l} vs {}", v.hex, v.l);
            assert!((c - v.c).abs() < 1e-9, "{}: C {c} vs {}", v.hex, v.c);
            assert!((h - v.h).abs() < 1e-9, "{}: H {h} vs {}", v.hex, v.h);
        }
    }
}
