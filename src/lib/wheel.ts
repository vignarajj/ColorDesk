import { hexToRgb, rgbToHsl } from "./contrast";

/** Position on the color wheel: hue in degrees (0 to 360) and saturation in percent (0 to 100). */
export interface WheelPosition {
  h: number;
  s: number;
}

export function hslToHex(h: number, s: number, l: number): string {
  const sNorm = s / 100;
  const lNorm = l / 100;
  const a = sNorm * Math.min(lNorm, 1 - lNorm);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = lNorm - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * c)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
}

/** Where a color sits on the wheel; unparseable input maps to the center. */
export function hexToWheel(hex: string): WheelPosition {
  let rgb: [number, number, number];
  try {
    rgb = hexToRgb(hex);
  } catch {
    return { h: 0, s: 0 };
  }
  const [h, s] = rgbToHsl(...rgb);
  return { h: Math.round(h) % 360, s: Math.round(s * 100) };
}
