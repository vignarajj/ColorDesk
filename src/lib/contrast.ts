import { hexToOklch, oklchToHex } from "./oklch";

export interface SandboxPalette {
  surface: string;
  card: string;
  text: string;
  primary: string;
  secondary: string;
  accent: string;
}

// WCAG 2.2 relative luminance for opaque sRGB. Compare before formatting.
function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(channel => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(text: string, background: string, minimum = 4.5) {
  const a = luminance(text);
  const b = luminance(background);
  const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  return { ratio, passes: ratio >= minimum };
}

const HEX_3_OR_6 = /^[0-9a-f]{3}$|^[0-9a-f]{6}$/i;

/** Parses a 3- or 6-digit hex color. Anything else throws, so a bad value can never become NaN. */
export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  if (!HEX_3_OR_6.test(clean)) throw new Error(`Invalid hex color: ${hex}`);
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

const LIGHTNESS_STEP = 0.5;

/** Search both directions in half-point OKLCH steps, including black and white. */
export function fixContrastOklch(text: string, background: string, target = 4.5): string {
  if (contrastRatio(text, background, target).passes) return text.toUpperCase();
  const start = hexToOklch(text);
  for (let delta = LIGHTNESS_STEP; delta <= 100; delta += LIGHTNESS_STEP) {
    for (const l of [start.l - delta, start.l + delta]) {
      if (l < 0 || l > 100) continue;
      const hex = oklchToHex({ ...start, l });
      if (contrastRatio(hex, background, target).passes) return hex;
    }
  }
  return readableTextOn(background);
}

/**
 * The lowest ratio each brand role may have against the card. Primary is used as text (the
 * Secondary and Ghost buttons), so it needs more than the two roles that only fill shapes.
 */
export const ROLE_MIN_RATIO = { primary: 4.5, secondary: 3, accent: 3 } as const;

type BrandRole = keyof typeof ROLE_MIN_RATIO;

// Each entry says which current role's color each new role receives: [primary, secondary, accent].
const SHUFFLES: ReadonlyArray<readonly [BrandRole, BrandRole, BrandRole]> = [
  ["accent", "primary", "secondary"],
  ["secondary", "accent", "primary"],
  ["accent", "secondary", "primary"],
  ["secondary", "primary", "accent"],
  ["primary", "accent", "secondary"],
];

/**
 * Reassigns the primary, secondary and accent colors to different roles, but only to a
 * combination where every role still meets its ROLE_MIN_RATIO on the card. Returns the same palette
 * object when no such combination exists.
 */
export function shufflePaletteRoles(palette: SandboxPalette): SandboxPalette {
  for (const [p, s, a] of SHUFFLES) {
    const next = { ...palette, primary: palette[p], secondary: palette[s], accent: palette[a] };
    const unchanged =
      next.primary === palette.primary && next.secondary === palette.secondary && next.accent === palette.accent;
    if (unchanged) continue;
    const accessible = (Object.keys(ROLE_MIN_RATIO) as BrandRole[]).every(
      (role) => contrastRatio(next[role], next.card).ratio >= ROLE_MIN_RATIO[role]
    );
    if (accessible) return next;
  }
  return palette;
}

/** Black or white text, whichever has the higher ratio on the given background. */
export function readableTextOn(bgHex: string): "#FFFFFF" | "#000000" {
  return contrastRatio("#FFFFFF", bgHex).ratio >= contrastRatio("#000000", bgHex).ratio
    ? "#FFFFFF"
    : "#000000";
}

// Lightness is reflected as L' = 112 - L rather than 100 - L: a near-white surface (about 98)
// becomes a near-black one (about 14) instead of pure black, and a dark surface (about 20) becomes
// a light one (about 92) instead of a mid-gray that no text can read well on.
const LIGHTNESS_MIRROR = 112;

function invertLightness(hex: string): string {
  const { l, c, h } = hexToOklch(hex);
  return oklchToHex({ l: Math.min(100, Math.max(0, LIGHTNESS_MIRROR - l)), c, h });
}

/**
 * Inverts the OKLCH lightness of the surface, card and text (a light palette becomes dark and the
 * other way round, see LIGHTNESS_MIRROR), keeping their hue and chroma. The brand colors are left alone, and the text is
 * then adjusted if needed so it still meets 4.5:1 on the new card.
 */
export function generateDarkTwin(palette: SandboxPalette): SandboxPalette {
  const surface = invertLightness(palette.surface);
  const card = invertLightness(palette.card);
  const text = fixContrastOklch(invertLightness(palette.text), card, 4.5);
  return { ...palette, surface, card, text };
}
