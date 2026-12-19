export interface DesignToken {
  name: string;
  hex: string;
}

export type ExportFormat =
  | "tailwind-v4"
  | "css"
  | "swiftui"
  | "flutter"
  | "w3c-json";

function sanitizeSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "color"
  );
}

const SWIFT_RESERVED = new Set(
  (
    "associatedtype class deinit enum extension fileprivate func import init inout internal let open " +
    "operator private precedencegroup protocol public rethrows static struct subscript typealias var " +
    "break case catch continue default defer do else fallthrough for guard if in repeat return throw " +
    "switch where while Any as await false is nil self Self super throws true try"
  ).split(" ")
);

const DART_RESERVED = new Set(
  (
    "abstract as assert async await break case catch class const continue covariant default deferred do " +
    "dynamic else enum export extends extension external factory false final finally for Function get " +
    "hide if implements import in interface is late library mixin new null on operator part required " +
    "rethrow return set show static super switch sync this throw true try typedef var void while with yield"
  ).split(" ")
);

/** A camelCase identifier that is valid in the target language: a leading digit gets a `color`
 * prefix, and a reserved word gets a `Color` suffix (Swift and Dart cannot escape every keyword). */
function toIdentifier(name: string, reserved: Set<string>): string {
  const parts = sanitizeSlug(name).split("-");
  let id = parts.map((p, idx) => (idx === 0 ? p : p.charAt(0).toUpperCase() + p.slice(1))).join("");
  if (/^[0-9]/.test(id)) id = `color${id.charAt(0).toUpperCase()}${id.slice(1)}`;
  if (reserved.has(id)) id = `${id}Color`;
  return id;
}

/** Makes every name distinct: later repeats get 2, 3, ... (never the same as a name already used). */
function uniqueNames(
  tokens: DesignToken[],
  make: (name: string) => string,
  withNumber: (base: string, n: number) => string
): string[] {
  const used = new Set<string>();
  return tokens.map((t) => {
    const base = make(t.name);
    let candidate = base;
    for (let n = 2; used.has(candidate); n++) candidate = withNumber(base, n);
    used.add(candidate);
    return candidate;
  });
}

const slugNames = (tokens: DesignToken[]) => uniqueNames(tokens, sanitizeSlug, (b, n) => `${b}-${n}`);
const identifierNames = (tokens: DesignToken[], reserved: Set<string>) =>
  uniqueNames(tokens, (n) => toIdentifier(n, reserved), (b, n) => `${b}${n}`);

export interface ParsedTokens {
  tokens: DesignToken[];
  /** Things the user should know about how the input was read (dropped alpha, skipped values). */
  warnings: string[];
}

/** `#RGB`, `#RGBA`, `#RRGGBB` or `#RRGGBBAA` as `#RRGGBB`, or null when it is not a hex color. */
function normalizeHex(raw: string): { hex: string; hadAlpha: boolean } | null {
  const match = /^#([0-9a-f]+)$/i.exec(raw.trim());
  if (!match) return null;
  let digits = match[1];
  if (digits.length === 3 || digits.length === 4) {
    digits = digits
      .split("")
      .map((c) => c + c)
      .join("");
  }
  if (digits.length !== 6 && digits.length !== 8) return null;
  return { hex: `#${digits.slice(0, 6).toUpperCase()}`, hadAlpha: digits.length === 8 };
}

/**
 * Parses CSS :root blocks, Tailwind v4 @theme blocks, or W3C Design Token JSON. Short (#RGB) hex
 * is expanded, alpha is dropped with a warning, and a value that is not a hex color is skipped
 * with a warning.
 */
export function parseImportedTokensWithWarnings(input: string): ParsedTokens {
  const trimmed = input.trim();
  const warnings: string[] = [];
  if (!trimmed) return { tokens: [], warnings };

  const accept = (name: string, raw: string, into: DesignToken[]) => {
    const color = normalizeHex(raw);
    if (!color) {
      warnings.push(`Skipped ${name}: ${raw} is not a valid hex color.`);
      return;
    }
    if (color.hadAlpha) warnings.push(`${name}: the alpha channel of ${raw} was ignored (saved as ${color.hex}).`);
    into.push({ name, hex: color.hex });
  };

  // Try JSON (W3C Design Token or array backup)
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const tokens: DesignToken[] = [];
      const walk = (node: unknown, prefix: string) => {
        if (Array.isArray(node)) {
          for (const item of node) {
            if (
              item &&
              typeof item === "object" &&
              "hex" in item &&
              typeof (item as { hex: unknown }).hex === "string"
            ) {
              const name =
                "name" in item && typeof (item as { name: unknown }).name === "string"
                  ? (item as { name: string }).name
                  : "token";
              accept(name, (item as { hex: string }).hex, tokens);
            }
          }
          return;
        }
        if (node && typeof node === "object") {
          const obj = node as Record<string, unknown>;
          if (typeof obj.$value === "string" && /^#[0-9a-f]+$/i.test(obj.$value.trim())) {
            accept(prefix || "token", obj.$value, tokens);
            return;
          }
          for (const [k, v] of Object.entries(obj)) {
            if (!k.startsWith("$")) {
              walk(v, prefix ? `${prefix}-${k}` : k);
            }
          }
        }
      };
      walk(parsed, "");
      if (tokens.length > 0) return { tokens, warnings };
    } catch {
      // Fall through to CSS regex parser
    }
    warnings.length = 0;
  }

  // CSS :root or Tailwind v4 @theme variables
  const varRegex = /--(?:color-)?([a-zA-Z0-9_-]+)\s*:\s*(#[0-9A-Fa-f]+)(?![0-9A-Za-z])/g;
  const result: DesignToken[] = [];
  let match: RegExpExecArray | null;
  while ((match = varRegex.exec(trimmed)) !== null) {
    accept(match[1], match[2], result);
  }
  if (result.length > 0 || warnings.length > 0) return { tokens: result, warnings };

  // Bare hex fallback. Short colors (#abc) are read only when the input is nothing but colors, so
  // "issue #123" in a sentence is not mistaken for one.
  const onlyColors = /^(#[0-9a-f]{3,8}[\s,;]*)+$/i.test(trimmed);
  const bareRegex = onlyColors ? /#[0-9A-Fa-f]{3,8}(?![0-9A-Za-z])/g : /#[0-9A-Fa-f]{6}(?:[0-9A-Fa-f]{2})?(?![0-9A-Za-z])/g;
  const bare: DesignToken[] = [];
  let idx = 1;
  while ((match = bareRegex.exec(trimmed)) !== null) {
    accept(`color-${idx++}`, match[0], bare);
  }
  return { tokens: bare, warnings };
}

export function parseImportedTokens(input: string): DesignToken[] {
  return parseImportedTokensWithWarnings(input).tokens;
}

export function exportTokens(tokens: DesignToken[], format: ExportFormat): string {
  switch (format) {
    case "css": {
      const names = slugNames(tokens);
      const lines = tokens.map((t, i) => `  --${names[i]}: ${t.hex};`);
      return `:root {\n${lines.join("\n")}\n}`;
    }
    case "tailwind-v4": {
      const names = slugNames(tokens);
      const lines = tokens.map((t, i) => `  --color-${names[i]}: ${t.hex};`);
      return `@theme {\n${lines.join("\n")}\n}`;
    }
    case "swiftui": {
      const names = identifierNames(tokens, SWIFT_RESERVED);
      const lines = tokens.map((t, i) => {
        const clean = t.hex.replace("#", "");
        const r = (parseInt(clean.slice(0, 2), 16) / 255).toFixed(3);
        const g = (parseInt(clean.slice(2, 4), 16) / 255).toFixed(3);
        const b = (parseInt(clean.slice(4, 6), 16) / 255).toFixed(3);
        return `  static let ${names[i]} = Color(red: ${r}, green: ${g}, blue: ${b})`;
      });
      return `import SwiftUI\n\nextension Color {\n${lines.join("\n")}\n}`;
    }
    case "flutter": {
      const names = identifierNames(tokens, DART_RESERVED);
      const lines = tokens.map((t, i) => {
        const clean = t.hex.replace("#", "").toUpperCase();
        return `  static const Color ${names[i]} = Color(0xFF${clean});`;
      });
      return `import 'package:flutter/material.dart';\n\nclass AppColors {\n${lines.join("\n")}\n}`;
    }
    case "w3c-json": {
      const obj: Record<string, { $value: string; $type: string }> = {};
      const names = slugNames(tokens);
      tokens.forEach((t, i) => {
        obj[names[i]] = { $value: t.hex, $type: "color" };
      });
      return JSON.stringify(obj, null, 2);
    }
  }
}

const MAX_CARD_SWATCHES = 5;

export function renderSwatchCardDataUrl(tokens: DesignToken[]): string | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 180;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#0B0D12";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const shown = tokens.slice(0, MAX_CARD_SWATCHES);
  const w = Math.floor((canvas.width - 48) / Math.max(shown.length, 1));
  shown.forEach((tok, idx) => {
    const x = 24 + idx * w;
    ctx.fillStyle = tok.hex;
    ctx.fillRect(x, 24, w - 10, 96);
    ctx.fillStyle = "#F8FAFC";
    ctx.font = "12px monospace";
    ctx.fillText(tok.hex, x, 142);
    ctx.fillStyle = "#94A3B8";
    ctx.fillText(tok.name.slice(0, 12), x, 160);
  });
  const hidden = tokens.length - shown.length;
  if (hidden > 0) {
    ctx.fillStyle = "#94A3B8";
    ctx.font = "12px monospace";
    ctx.textAlign = "right";
    ctx.fillText(`+${hidden} more`, canvas.width - 24, 176);
  }
  return canvas.toDataURL("image/png");
}
