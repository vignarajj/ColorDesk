use palette::color_difference::Ciede2000;
use palette::{FromColor, Hsl, Lab, Srgb};
use serde::{Deserialize, Serialize};

use super::hex_to_srgb;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NamedColor {
    pub name: String,
    pub hex: String,
    pub delta_e: f64,
}

/// Broad perceptual anchor dictionary (sRGB hex, human name) across all hues & lightnesses.
const COLOR_DICTIONARY: &[(&str, &str)] = &[
    ("#000000", "Obsidian Black"),
    ("#0B0D12", "Surface Obsidian"),
    ("#141821", "Card Slate"),
    ("#1E293B", "Deep Slate"),
    ("#334155", "Graphite Slate"),
    ("#64748B", "Cool Pewter"),
    ("#94A3B8", "Silver Mist"),
    ("#CBD5E1", "Frost Gray"),
    ("#E2E8F0", "Cloud Ice"),
    ("#F8FAFC", "Porcelain White"),
    ("#FFFFFF", "Pure White"),
    // Reds, Roses & Pinks
    ("#991B1B", "Burgundy Velvet"),
    ("#DC2626", "Scarlet Red"),
    ("#EF4444", "Crimson Signal"),
    ("#CE3B65", "Crimson Berry"),
    ("#E11D48", "Ruby Rose"),
    ("#F43F5E", "Coral Rose"),
    ("#FB7185", "Blush Flamingo"),
    ("#EC4899", "Magenta Pulse"),
    ("#F472B6", "Sakura Pink"),
    ("#DB2777", "Cerise Berry"),
    // Oranges & Yellows
    ("#FF5733", "Vermilion Ember"),
    ("#EA580C", "Burnt Tangerine"),
    ("#F97316", "Tangerine Blaze"),
    ("#FB923C", "Apricot Glow"),
    ("#F59E0B", "Amber Gold"),
    ("#EAB308", "Saffron Sun"),
    ("#FACC15", "Solar Canary"),
    ("#FEF08A", "Buttercream"),
    // Greens & Teals
    ("#84CC16", "Electric Lime"),
    ("#4ADE80", "Mint Meadow"),
    ("#22C55E", "Emerald Leaf"),
    ("#00C853", "Vivid Jade"),
    ("#10B981", "Seafoam Emerald"),
    ("#00A389", "Persian Green"),
    ("#2A9D8F", "Accent Mint"),
    ("#14B8A6", "Teal Lagoon"),
    ("#0F766E", "Deep Pine Teal"),
    // Cyans & Blues
    ("#06B6D4", "Cyan Horizon"),
    ("#22D3EE", "Electric Aqua"),
    ("#43F7EE", "Aurora Cyan"),
    ("#38BDF8", "Glacier Sky"),
    ("#0EA5E9", "Sky Cerulean"),
    ("#2563EB", "Royal Cobalt"),
    ("#3B82F6", "Cobalt Azure"),
    ("#1D4ED8", "Sapphire Blue"),
    ("#1E3A8A", "Midnight Navy"),
    // Indigos & Purples
    ("#5E6AD2", "Primary Indigo"),
    ("#3F51B5", "Royal Indigo"),
    ("#6366F1", "Electric Indigo"),
    ("#818CF8", "Periwinkle Mist"),
    ("#8B5CF6", "Ultraviolet Glow"),
    ("#7C3AED", "Vivid Violet"),
    ("#8E24AA", "Orchid Plum"),
    ("#A855F7", "Amethyst Violet"),
    ("#C084FC", "Lavender Bloom"),
    ("#D946EF", "Fuchsia Neon"),
];

fn hex_to_lab(hex: &str) -> Result<Lab, String> {
    let [r, g, b] = hex_to_srgb(hex)?;
    Ok(Lab::from_color(Srgb::new(r as f32, g as f32, b as f32)))
}

fn algorithmic_hsl_name(hex: &str) -> String {
    let Ok([r, g, b]) = hex_to_srgb(hex) else {
        return "Custom Color".to_string();
    };
    let hsl = Hsl::from_color(Srgb::new(r as f32, g as f32, b as f32));
    let h = hsl.hue.into_positive_degrees();
    let s = hsl.saturation;
    let l = hsl.lightness;

    if s < 0.10 {
        return if l > 0.90 {
            "Pure White"
        } else if l > 0.65 {
            "Silver Mist"
        } else if l > 0.35 {
            "Slate Gray"
        } else {
            "Charcoal Ink"
        }
        .to_string();
    }

    let tone = if l < 0.28 {
        "Deep"
    } else if l > 0.72 {
        "Soft"
    } else if s > 0.70 {
        "Vivid"
    } else {
        "Muted"
    };

    let hue_name = match h as u16 {
        0..=14 | 345..=360 => "Crimson",
        15..=34 => "Coral",
        35..=52 => "Amber",
        53..=70 => "Gold",
        71..=145 => "Emerald",
        146..=178 => "Teal",
        179..=205 => "Cyan",
        206..=245 => "Azure",
        246..=275 => "Indigo",
        276..=310 => "Violet",
        _ => "Rose",
    };

    format!("{tone} {hue_name}")
}

/// Instant offline CIEDE2000 nearest-neighbor color naming with perceptual HSL fallback.
pub fn name_color_ciede2000(hex: &str) -> Result<NamedColor, String> {
    let target_lab = hex_to_lab(hex)?;
    let mut best_name = "Custom Color".to_string();
    let mut best_hex = hex.to_uppercase();
    let mut best_delta = f64::MAX;

    for &(dict_hex, dict_name) in COLOR_DICTIONARY {
        if let Ok(dict_lab) = hex_to_lab(dict_hex) {
            let de = target_lab.difference(dict_lab) as f64;
            if de < best_delta {
                best_delta = de;
                best_name = dict_name.to_string();
                best_hex = dict_hex.to_string();
            }
        }
    }

    if best_delta > 14.0 {
        best_name = algorithmic_hsl_name(hex);
    }

    Ok(NamedColor {
        name: best_name,
        hex: best_hex,
        delta_e: (best_delta * 100.0).round() / 100.0,
    })
}

/// Algorithmic Gradient Storyteller combining angle, start/end hue, and luminance trajectory.
pub fn describe_gradient_story(start_hex: &str, end_hex: &str, angle_deg: f64) -> String {
    let start_lab = hex_to_lab(start_hex).unwrap_or_else(|_| Lab::new(50.0, 0.0, 0.0));
    let end_lab = hex_to_lab(end_hex).unwrap_or_else(|_| Lab::new(50.0, 0.0, 0.0));

    let direction = match ((angle_deg.rem_euclid(360.0) / 45.0).round() as i32) % 8 {
        0 | 4 => "Vertical",
        2 | 6 => "Horizontal",
        _ => "Diagonal",
    };

    let end_name = name_color_ciede2000(end_hex)
        .map(|n| n.name)
        .unwrap_or_else(|_| "Prism".to_string());
    let core_word = end_name.split_whitespace().next().unwrap_or("Prism");

    let dl = end_lab.l - start_lab.l;
    let trajectory = if dl > 12.0 {
        "Surge"
    } else if dl < -12.0 {
        "Descent"
    } else {
        "Drift"
    };

    format!("{direction} {core_word} {trajectory}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exact_match_returns_persian_green_with_zero_delta() {
        let res = name_color_ciede2000("#00A389").unwrap();
        assert_eq!(res.name, "Persian Green");
        assert!(res.delta_e < 0.01);
    }

    #[test]
    fn crimson_berry_never_maps_to_pure_white() {
        let res = name_color_ciede2000("#CE3B65").unwrap();
        assert_ne!(res.name, "Pure White");
        assert_eq!(res.name, "Crimson Berry");
    }

    #[test]
    fn near_match_finds_closest_perceptual_name() {
        let res = name_color_ciede2000("#02A187").unwrap();
        assert_eq!(res.name, "Persian Green");
        assert!(res.delta_e < 3.0);
    }

    #[test]
    fn naming_commands_reject_multibyte_hex_without_panicking() {
        assert!(name_color_ciede2000("€€").is_err());
        assert!(name_color_ciede2000("aa€a").is_err());
        // The gradient story falls back to neutral colors for an unparseable endpoint.
        let story = describe_gradient_story("€€", "#FFFFFF", 90.0);
        assert!(!story.is_empty());
        let story = describe_gradient_story("#000000", "aa€a", 90.0);
        assert!(!story.is_empty());
    }

    #[test]
    fn gradient_storyteller_builds_diagonal_surge() {
        let story = describe_gradient_story("#00A389", "#43F7EE", 135.0);
        assert_eq!(story, "Diagonal Aurora Surge");
    }

    #[test]
    fn lab_matches_published_srgb_reference_values() {
        // sRGB to CIELAB under D65, the standard published values (to one decimal place).
        let reference = [
            ("#000000", [0.0, 0.0, 0.0]),
            ("#FFFFFF", [100.0, 0.0, 0.0]),
            ("#808080", [53.6, 0.0, 0.0]),
            ("#FF0000", [53.2, 80.1, 67.2]),
            ("#00FF00", [87.7, -86.2, 83.2]),
            ("#0000FF", [32.3, 79.2, -107.9]),
            ("#FFFF00", [97.1, -21.6, 94.5]),
        ];
        for (hex, [l, a, b]) in reference {
            let lab = hex_to_lab(hex).unwrap();
            assert!(
                (f64::from(lab.l) - l).abs() < 0.2,
                "{hex}: L {} vs {l}",
                lab.l
            );
            assert!(
                (f64::from(lab.a) - a).abs() < 0.2,
                "{hex}: a {} vs {a}",
                lab.a
            );
            assert!(
                (f64::from(lab.b) - b).abs() < 0.2,
                "{hex}: b {} vs {b}",
                lab.b
            );
        }
    }

    #[test]
    fn names_match_the_recorded_vectors() {
        // Golden values: a change here means the naming of a color changed on purpose (an anchor was
        // added or moved) and the file should be regenerated, not that a test is flaky.
        #[derive(serde::Deserialize)]
        struct Vector {
            hex: String,
            name: String,
            #[serde(rename = "deltaE")]
            delta_e: f64,
        }
        let vectors: Vec<Vector> =
            serde_json::from_str(include_str!("naming-vectors.json")).unwrap();
        assert!(vectors.len() >= 20);
        for v in vectors {
            let named = name_color_ciede2000(&v.hex).unwrap();
            assert_eq!(named.name, v.name, "{}", v.hex);
            assert!(
                (named.delta_e - v.delta_e).abs() < 0.006,
                "{}: {} vs {}",
                v.hex,
                named.delta_e,
                v.delta_e
            );
        }
    }

    #[test]
    fn an_exact_anchor_has_no_distance_and_every_name_is_non_empty() {
        for v in ["#000000", "#FFFFFF", "#00A389", "#7C3AED", "#123456"] {
            let named = name_color_ciede2000(v).unwrap();
            assert!(!named.name.trim().is_empty(), "{v}");
            assert!(
                named.delta_e >= 0.0 && named.delta_e < 40.0,
                "{v}: {}",
                named.delta_e
            );
        }
        assert_eq!(name_color_ciede2000("#00A389").unwrap().delta_e, 0.0);
    }
}
