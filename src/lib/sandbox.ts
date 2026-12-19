import { generateDarkTwin, type SandboxPalette } from "./contrast";
import { hexToOklch } from "./oklch";

export type SandboxMode = "light" | "dark";

/**
 * The sandbox keeps two palettes and shows one of them. The brand colors (primary, secondary and
 * accent) are shared; each side has its own surface, card and text.
 */
export interface SandboxState {
  light: SandboxPalette;
  dark: SandboxPalette;
  mode: SandboxMode;
}

// Below this OKLCH lightness a surface counts as dark (the midpoint of the scale).
const DARK_SURFACE_L = 50;

/**
 * Starts from one palette: it becomes the light or the dark side by how light its surface is, the
 * other side is its twin, and the side it belongs to is shown.
 */
export function createSandbox(palette: SandboxPalette): SandboxState {
  const twin = generateDarkTwin(palette);
  return hexToOklch(palette.surface).l < DARK_SURFACE_L
    ? { light: twin, dark: palette, mode: "dark" }
    : { light: palette, dark: twin, mode: "light" };
}

export function currentPalette(state: SandboxState): SandboxPalette {
  return state[state.mode];
}

export function showMode(state: SandboxState, mode: SandboxMode): SandboxState {
  return { ...state, mode };
}

/** Applies an edit to the palette on screen. The brand colors go to both sides. */
export function editCurrent(state: SandboxState, next: SandboxPalette): SandboxState {
  const brand = { primary: next.primary, secondary: next.secondary, accent: next.accent };
  const other: SandboxMode = state.mode === "light" ? "dark" : "light";
  return {
    ...state,
    [state.mode]: next,
    [other]: { ...state[other], ...brand },
  };
}

/** Rebuilds the dark side from the light side, discarding changes made to the dark side, and shows it. */
export function rebuildDark(state: SandboxState): SandboxState {
  return { ...state, dark: generateDarkTwin(state.light), mode: "dark" };
}

const PALETTE_KEYS = ["surface", "card", "text", "primary", "secondary", "accent"] as const;

/** A palette from stored data: all six colors must be hex, anything else is dropped. */
function decodePalette(value: unknown): SandboxPalette | null {
  if (typeof value !== "object" || value === null) return null;
  const fields = value as Record<string, unknown>;
  const palette: Partial<SandboxPalette> = {};
  for (const key of PALETTE_KEYS) {
    const hex = fields[key];
    if (typeof hex !== "string" || !/^#[0-9A-Fa-f]{6}$/.test(hex)) return null;
    palette[key] = hex.toUpperCase();
  }
  return palette as SandboxPalette;
}

/**
 * Reads a stored theme: both sides and the side that was shown, or a single palette as older versions
 * saved it (which becomes a sandbox the way an applied brand does). Anything else gives null.
 */
export function decodeSandbox(json: string): SandboxState | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const { light, dark, mode } = parsed as Record<string, unknown>;
  if (light === undefined && dark === undefined && mode === undefined) {
    const palette = decodePalette(parsed);
    return palette && createSandbox(palette);
  }
  const lightSide = decodePalette(light);
  const darkSide = decodePalette(dark);
  if (!lightSide || !darkSide || (mode !== "light" && mode !== "dark")) return null;
  return { light: lightSide, dark: darkSide, mode };
}
