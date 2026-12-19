use palette::{FromColor, Lab, Srgb};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GradientStop {
    pub hex: String,
    pub position: f64, // 0.0 to 100.0
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtractedGradient {
    pub stops: Vec<GradientStop>,
    pub angle_deg: f64,
    pub css: String,
}

#[derive(Debug, Clone, Copy)]
pub struct SampledPixel {
    pub r: u8,
    pub g: u8,
    pub b: u8,
    pub t: f64, // 0.0..=1.0 along vector
}

fn pixel_to_lab(p: SampledPixel) -> [f64; 3] {
    let srgb = Srgb::new(p.r as f32 / 255.0, p.g as f32 / 255.0, p.b as f32 / 255.0);
    let lab = Lab::from_color(srgb);
    [lab.l as f64, lab.a as f64, lab.b as f64]
}

/// Perpendicular Euclidean distance in CIELAB space from point `p` to segment `a -> b`.
fn lab_perpendicular_distance(p: (f64, [f64; 3]), a: (f64, [f64; 3]), b: (f64, [f64; 3])) -> f64 {
    let dt = b.0 - a.0;
    if dt.abs() < 1e-9 {
        let dl = p.1[0] - a.1[0];
        let da = p.1[1] - a.1[1];
        let db = p.1[2] - a.1[2];
        return (dl * dl + da * da + db * db).sqrt();
    }
    let ratio = ((p.0 - a.0) / dt).clamp(0.0, 1.0);
    let interp = [
        a.1[0] + ratio * (b.1[0] - a.1[0]),
        a.1[1] + ratio * (b.1[1] - a.1[1]),
        a.1[2] + ratio * (b.1[2] - a.1[2]),
    ];
    let dl = p.1[0] - interp[0];
    let da = p.1[1] - interp[1];
    let db = p.1[2] - interp[2];
    (dl * dl + da * da + db * db).sqrt()
}

fn rdp_indices(
    points: &[(f64, [f64; 3])],
    start: usize,
    end: usize,
    epsilon: f64,
    keep: &mut Vec<usize>,
) {
    if end <= start + 1 {
        return;
    }
    let mut max_dist = 0.0;
    let mut max_idx = start;
    for i in (start + 1)..end {
        let d = lab_perpendicular_distance(points[i], points[start], points[end]);
        if d > max_dist {
            max_dist = d;
            max_idx = i;
        }
    }
    if max_dist > epsilon {
        rdp_indices(points, start, max_idx, epsilon, keep);
        keep.push(max_idx);
        rdp_indices(points, max_idx, end, epsilon, keep);
    }
}

/// Simplify sampled pixels along a vector into inflection stops via Ramer-Douglas-Peucker in CIELAB.
pub fn simplify_gradient_stops(
    samples: &[SampledPixel],
    epsilon: f64,
    angle_deg: f64,
) -> ExtractedGradient {
    if samples.is_empty() {
        return ExtractedGradient {
            stops: vec![],
            angle_deg,
            css: String::new(),
        };
    }
    if samples.len() == 1 {
        let p = samples[0];
        let hex = format!("#{:02X}{:02X}{:02X}", p.r, p.g, p.b);
        return ExtractedGradient {
            stops: vec![
                GradientStop {
                    hex: hex.clone(),
                    position: 0.0,
                },
                GradientStop {
                    hex: hex.clone(),
                    position: 100.0,
                },
            ],
            angle_deg,
            css: format!(
                "linear-gradient({:.0}deg, {} 0%, {} 100%)",
                angle_deg, hex, hex
            ),
        };
    }

    let lab_points: Vec<(f64, [f64; 3])> =
        samples.iter().map(|&p| (p.t, pixel_to_lab(p))).collect();
    let mut keep = vec![0usize];
    rdp_indices(&lab_points, 0, lab_points.len() - 1, epsilon, &mut keep);
    keep.push(lab_points.len() - 1);
    keep.sort_unstable();
    keep.dedup();

    let stops: Vec<GradientStop> = keep
        .into_iter()
        .map(|idx| {
            let p = samples[idx];
            GradientStop {
                hex: format!("#{:02X}{:02X}{:02X}", p.r, p.g, p.b),
                position: (p.t * 100.0).round(),
            }
        })
        .collect();

    let css = format_linear_gradient(angle_deg, &stops);
    ExtractedGradient {
        stops,
        angle_deg,
        css,
    }
}

pub fn format_linear_gradient(angle_deg: f64, stops: &[GradientStop]) -> String {
    let parts: Vec<String> = stops
        .iter()
        .map(|s| format!("{} {:.0}%", s.hex, s.position))
        .collect();
    format!("linear-gradient({:.0}deg, {})", angle_deg, parts.join(", "))
}

pub fn compute_css_angle(x1: f64, y1: f64, x2: f64, y2: f64) -> f64 {
    let dx = x2 - x1;
    let dy = y2 - y1;
    // CSS 0deg points up (0, -1), 90deg points right (1, 0)
    let rad = dx.atan2(-dy);
    (rad.to_degrees().rem_euclid(360.0)).round()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rdp_detects_middle_inflection_stop() {
        // Linearly interpolate #00A389 -> #3B82F6 (at 0.5) -> #FFFFFF
        let mut samples = Vec::new();
        for i in 0..=20 {
            let t = i as f64 / 20.0;
            let (r, g, b) = if t <= 0.5 {
                let u = t * 2.0;
                (
                    (0.0 + u * 59.0) as u8,
                    (163.0 + u * (130.0 - 163.0)) as u8,
                    (137.0 + u * (246.0 - 137.0)) as u8,
                )
            } else {
                let u = (t - 0.5) * 2.0;
                (
                    (59.0 + u * (255.0 - 59.0)) as u8,
                    (130.0 + u * (255.0 - 130.0)) as u8,
                    (246.0 + u * (255.0 - 246.0)) as u8,
                )
            };
            samples.push(SampledPixel { r, g, b, t });
        }

        let grad = simplify_gradient_stops(&samples, 4.0, 135.0);
        assert!(
            grad.stops.len() >= 3,
            "expected >=3 stops, got {:?}",
            grad.stops
        );
        assert_eq!(grad.stops.first().unwrap().position, 0.0);
        assert_eq!(grad.stops.last().unwrap().position, 100.0);
        assert!(grad.css.starts_with("linear-gradient(135deg,"));
    }

    #[test]
    fn css_angle_matches_standard_directions() {
        assert_eq!(compute_css_angle(0.0, 100.0, 0.0, 0.0), 0.0);
        assert_eq!(compute_css_angle(0.0, 0.0, 100.0, 0.0), 90.0);
        assert_eq!(compute_css_angle(0.0, 0.0, 0.0, 100.0), 180.0);
    }
}
