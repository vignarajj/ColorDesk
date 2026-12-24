import { hexToRgb, rgbToHsl } from "../src/lib/contrast";
import { hexToOklch, oklchToHex } from "../src/lib/oklch";
import { rgb } from "./engine";

// Familiar names for exact values. Other colors get descriptive hue and tone labels.
const names = {
  "000000": "Black",
  FFFFFF: "White",
  FF0000: "Red",
  "00FF00": "Lime",
  "0000FF": "Blue",
  FFFF00: "Yellow",
  "00FFFF": "Cyan",
  FF00FF: "Magenta",
  "008000": "Green",
  808080: "Gray",
  800080: "Purple",
  "008080": "Teal",
  "000080": "Navy",
  FFA500: "Orange",
  FFC0CB: "Pink",
  FFDB99: "Honey Peach",
  FF986E: "Apricot",
  EF6262: "Coral Red",
  "804D79": "Dusty Plum",
  "322D52": "Midnight Indigo",
  CDEBF1: "Ice Blue",
  "7DD3C8": "Sea Glass",
  "10968C": "Lagoon",
  "10526A": "Deep Ocean",
  "132F44": "Midnight Blue",
};
const hues = [
  [10, "Red"],
  [23, "Coral"],
  [39, "Orange"],
  [51, "Amber"],
  [67, "Yellow"],
  [90, "Lime"],
  [143, "Green"],
  [166, "Mint"],
  [176, "Teal"],
  [194, "Cyan"],
  [207, "Sky Blue"],
  [233, "Blue"],
  [253, "Indigo"],
  [272, "Violet"],
  [290, "Purple"],
  [318, "Magenta"],
  [340, "Pink"],
  [352, "Rose"],
  [361, "Red"],
];
export function colorName(hex) {
  const exact = names[hex.slice(1).toUpperCase()];
  if (exact) return exact;
  const [h, s, l] = rgbToHsl(...hexToRgb(hex));
  if (s < 0.1)
    return l < 0.1
      ? "Ink Black"
      : l < 0.28
        ? "Charcoal"
        : l < 0.47
          ? "Slate Gray"
          : l < 0.65
            ? "Stone Gray"
            : l < 0.84
              ? "Silver"
              : "Cloud White";
  if (h >= 15 && h < 45 && l < 0.58 && s < 0.75)
    return l < 0.3 ? "Dark Brown" : s < 0.22 ? "Taupe" : "Warm Brown";
  const hue = hues.find(([end]) => h < end)[1];
  const tone =
    l < 0.2
      ? "Midnight"
      : l < 0.35
        ? "Deep"
        : l > 0.87
          ? "Pale"
          : l > 0.7
            ? "Soft"
            : s < 0.4
              ? "Dusty"
              : s > 0.8
                ? "Vivid"
                : "Rich";
  return tone + " " + hue;
}
export function named(token) {
  return token.auto === true ||
    !token.name ||
    (token.auto === undefined && /^Color \d+$/.test(token.name))
    ? { ...token, name: colorName(token.hex), auto: true }
    : token;
}
export function mix(a, b, percent, space = "srgb") {
  const t = percent / 100;
  if (t === 0 || a === b) return a;
  if (t === 1) return b;
  const blend = (x, y) => x + (y - x) * t;
  if (space === "srgb") {
    const end = hexToRgb(b);
    return rgb(hexToRgb(a).map((x, i) => blend(x, end[i])));
  }
  // Interpolate Cartesian axes to avoid hue wrap and undefined neutral hues.
  const lab = (hex) => {
    const { l, c, h } = hexToOklch(hex),
      rad = (h * Math.PI) / 180;
    return [l, c * Math.cos(rad), c * Math.sin(rad)];
  };
  const end = lab(b),
    [l, x, y] = lab(a).map((v, i) => blend(v, end[i]));
  return oklchToHex({
    l,
    c: Math.hypot(x, y),
    h: (Math.atan2(y, x) * 180) / Math.PI,
  }).toUpperCase();
}
export function gradientCSS(kind, angle, stops) {
  const direction =
    kind === "linear"
      ? angle + "deg"
      : kind === "conic"
        ? "from " + angle + "deg"
        : "circle";
  return kind + "-gradient(" + direction + ", " + stops.join(", ") + ")";
}
