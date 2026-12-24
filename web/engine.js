import {
  hexToRgb,
  readableTextOn,
  fixContrastOklch,
} from "../src/lib/contrast";
import { hexToOklch, oklchToHex } from "../src/lib/oklch";
import {
  exportTokens,
  parseImportedTokensWithWarnings,
} from "../src/lib/tokens";
export const valid = (h) => typeof h === "string" && /^#[a-f0-9]{6}$/i.test(h);
export const rgb = (arr) =>
  "#" +
  Array.from(arr, (x) => Math.round(x).toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
export function scheme(base, mode, n) {
  const { h, c } = hexToOklch(base);
  return Array.from({ length: n }, (_, i) =>
    i === Math.floor(n / 2)
      ? base
      : oklchToHex({
          h:
            h +
            (i - Math.floor(n / 2)) *
              (mode === "Shades"
                ? 0
                : mode === "Triadic"
                  ? 120
                  : mode === "Complementary"
                    ? 180
                    : 24),
          l: 94 - (70 * i) / (n - 1),
          c:
            Math.max(0.06, c) *
            (0.5 + Math.sin((Math.PI * i) / (n - 1)) * 0.55),
        }).toUpperCase(),
  );
}
export function dominant(data) {
  const bins = new Map();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const key =
      (data[i] >> 4) * 256 + (data[i + 1] >> 4) * 16 + (data[i + 2] >> 4);
    const x = bins.get(key) || [0, 0, 0, 0];
    for (let j = 0; j < 3; j++) x[j] += data[i + j];
    x[3]++;
    bins.set(key, x);
  }
  const out = [];
  for (const [r, g, b, k] of [...bins.values()].sort((a, b) => b[3] - a[3])) {
    const v = [r / k, g / k, b / k];
    if (out.every((y) => Math.hypot(...v.map((z, i) => z - y[i])) > 43))
      out.push(v);
    if (out.length === 5) break;
  }
  return out.map(rgb);
}
export function theme(colors, dark) {
  const surface = dark ? "#18191D" : "#FFFFFF";
  const primary = fixContrastOklch(
    colors[Math.floor(colors.length / 2)],
    surface,
  );
  return {
    surface,
    primary,
    onPrimary: readableTextOn(primary),
    onSurface: dark ? "#FFFFFF" : "#19191C",
    secondary: fixContrastOklch(colors[1], surface),
    accent: colors.at(-1),
  };
}
export function decode(text) {
  if (text.length > 250000) throw Error("Use a file smaller than 250 KB.");
  if (text.trim().startsWith("{") && !text.includes("--")) {
    const obj = JSON.parse(text),
      list = [];
    function visit(x, path, depth) {
      if (depth > 20) throw Error("Too many nested groups.");
      if (!x || typeof x !== "object") return;
      const v = x.$value;
      if (v !== undefined) {
        if (valid(v)) list.push({ name: path, hex: v });
        else if (
          v?.colorSpace === "srgb" &&
          Array.isArray(v.components) &&
          v.components.length === 3 &&
          v.components.every((n) => Number.isFinite(n) && n >= 0 && n <= 1) &&
          (v.alpha ?? 1) === 1
        )
          list.push({ name: path, hex: rgb(v.components.map((n) => 255 * n)) });
        else throw Error("Use opaque sRGB tokens without aliases.");
      } else
        for (const [k, y] of Object.entries(x))
          if (!k.startsWith("$"))
            visit(y, path ? path + "-" + k : k, depth + 1);
    }
    visit(obj, "", 0);
    return list;
  }
  const result = parseImportedTokensWithWarnings(text);
  if (result.warnings.length) throw Error("Use opaque hex colors only.");
  return result.tokens;
}
export function output(tokens, format, source = "Palette") {
  if (format === "flutter" && source !== "Palette") {
    const roles = Object.fromEntries(
      tokens.map((t) => [t.name, "const Color(0xFF" + t.hex.slice(1) + ")"]),
    );
    return (
      exportTokens(tokens, format) +
      "\n\nfinal appTheme = ThemeData(\n  colorScheme: ColorScheme.fromSeed(\n    seedColor: " +
      roles.primary +
      ",\n    brightness: Brightness." +
      (source === "Dark theme" ? "dark" : "light") +
      ",\n  ).copyWith(\n" +
      ["surface", "onSurface", "primary", "onPrimary", "secondary"]
        .map((k) => "    " + k + ": " + roles[k] + ",")
        .join("\n") +
      "\n  ),\n);"
    );
  }

  const names = Array.from(
    exportTokens(tokens, "css").matchAll(/--([a-z0-9-]+):/g),
    (m) => m[1],
  );
  if (format === "Figma")
    return JSON.stringify(
      Object.fromEntries(
        tokens.map(({ hex }, i) => [
          names[i],
          {
            $type: "color",
            $value: {
              colorSpace: "srgb",
              components: hexToRgb(hex).map((x) => x / 255),
              alpha: 1,
              hex,
            },
          },
        ]),
      ),
      null,
      2,
    );
  if (format === "Compose")
    return (
      "import androidx.compose.ui.graphics.Color\n\n" +
      tokens
        .map(
          ({ hex }, i) =>
            "val Palette_" +
            names[i].replaceAll("-", "_") +
            " = Color(0xFF" +
            hex.slice(1) +
            ")",
        )
        .join("\n")
    );
  return exportTokens(tokens, format);
}
