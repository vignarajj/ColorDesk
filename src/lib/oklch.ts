// OKLCH <-> sRGB, using Björn Ottosson's OKLab matrices (the same ones the Rust `palette` crate
// uses). Lightness `l` is a percentage (0 to 100), like CSS `oklch(63% ...)` and the Rust
// `srgb_to_oklch`; the two are checked against each other with src/lib/oklch-vectors.json.

export interface Oklch {
  /** Lightness, 0 to 100. */
  l: number;
  /** Chroma, about 0 to 0.4. */
  c: number;
  /** Hue in degrees, 0 to 360. */
  h: number;
}

const HEX = /^#?([0-9a-f]{6})$/i;

function parseHex(hex: string): [number, number, number] {
  const match = HEX.exec(hex.trim());
  if (!match) throw new Error(`Invalid hex color: ${hex}`);
  const n = parseInt(match[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function hexToOklch(hex: string): Oklch {
  const [r, g, b] = parseHex(hex).map((v) => toLinear(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const chroma = Math.hypot(a, bb);
  const hue = chroma < 1e-6 ? 0 : ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360;
  return { l: L * 100, c: chroma, h: hue };
}

/** Linear sRGB for an OKLCH color; channels may fall outside 0..1 when it is out of gamut. */
function oklchToLinear({ l, c, h }: Oklch): [number, number, number] {
  const L = l / 100;
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l_ = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
}

const inGamut = (rgb: [number, number, number]) => rgb.every((v) => v >= -1e-6 && v <= 1 + 1e-6);

function toHex(rgb: [number, number, number]): string {
  return `#${rgb
    .map((v) => Math.round(Math.min(1, Math.max(0, fromLinear(Math.min(1, Math.max(0, v))))) * 255))
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()}`;
}

/**
 * The sRGB hex for an OKLCH color. Lightness outside 0..100 is clamped. A color outside the sRGB
 * gamut keeps its lightness and hue and loses only as much chroma as it must.
 */
export function oklchToHex(color: Oklch): string {
  const l = Math.min(100, Math.max(0, color.l));
  if (l <= 0) return "#000000";
  if (l >= 100) return "#FFFFFF";
  const wanted = { l, c: Math.max(0, color.c), h: color.h };
  const direct = oklchToLinear(wanted);
  if (inGamut(direct)) return toHex(direct);

  let low = 0;
  let high = wanted.c;
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    if (inGamut(oklchToLinear({ ...wanted, c: mid }))) low = mid;
    else high = mid;
  }
  return toHex(oklchToLinear({ ...wanted, c: low }));
}
