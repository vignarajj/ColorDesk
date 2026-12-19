export interface ColorInfo {
  hex: string;
  oklch: [number, number, number];
  oklchCss: string;
  displayP3: [number, number, number];
  displayP3Css: string;
}

export interface ColorInfoItem {
  hex: string;
  info?: ColorInfo;
  error?: string;
}

// Stand-in strings older versions stored when they did not know a color's real values.
// They are never valid colors and must not be shown, copied or written again.
export const PLACEHOLDER_OKLCH = "oklch(60% 0.15 200)";
export const PLACEHOLDER_DISPLAY_P3 = "color(display-p3)";

export function hasRealColorValues(values: { oklch: string; displayP3: string }): boolean {
  return values.oklch !== PLACEHOLDER_OKLCH && values.displayP3 !== PLACEHOLDER_DISPLAY_P3;
}

/** OKLCH and Display-P3 for a `#RRGGBB` color, computed in Rust. Rejects if the hex is invalid. */
export async function getColorInfo(hex: string): Promise<ColorInfo> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<ColorInfo>("color_info", { hex });
}

/** One result per input, each either the converted color or the reason it was rejected. */
export async function getColorInfoItems(hexes: string[]): Promise<ColorInfoItem[]> {
  if (hexes.length === 0) return [];
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<ColorInfoItem[]>("color_info_batch", { hexes });
}

/** Same as getColorInfo for many colors; rejects with the first invalid input's reason. */
export async function getColorInfoBatch(hexes: string[]): Promise<ColorInfo[]> {
  const items = await getColorInfoItems(hexes);
  return items.map((item) => {
    if (!item.info) throw new Error(item.error ?? `Invalid color: ${item.hex}`);
    return item.info;
  });
}
