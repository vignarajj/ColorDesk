import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  fixContrastOklch,
  generateDarkTwin,
  hexToRgb,
  readableTextOn,
  ROLE_MIN_RATIO,
  SandboxPalette,
  shufflePaletteRoles,
} from "./contrast";
import { hexToOklch } from "./oklch";


const hueGap = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

describe("WCAG 2.2 normal text", () => {
  it.each([
    ["#000", "#fff", 21], ["#fff", "#000", 21], ["#abc", "#abc", 1],
    ["#f00", "#fff", 3.99848], ["#0f0", "#000", 15.304], ["#00f", "#fff", 8.59247],
    ["#767676", "#fff", 4.54222], ["#777", "#fff", 4.47809],
  ] as const)("measures %s on %s", (text, bg, expected) => {
    const result = contrastRatio(text, bg);
    expect(result.ratio).toBeCloseTo(expected, 4);
    expect(result.passes).toBe(expected >= 4.5);
  });

  it("does not round a near miss up to a pass", () => {
    const result = contrastRatio("#777", "#fff");
    expect(result.ratio.toFixed(1)).toBe("4.5");
    expect(result.passes).toBe(false);
  });
  it("can fix text on intermediate gray cards", () => {
    for (const bg of ["#777777", "#808080", "#747474"]) {
      expect(contrastRatio(fixContrastOklch(bg, bg), bg).passes).toBe(true);
    }
  });
});

const lightPalette: SandboxPalette = {
  surface: "#F8FAFC",
  card: "#FFFFFF",
  text: "#0F172A",
  primary: "#5E6AD2",
  secondary: "#2A9D8F",
  accent: "#CA6810",
};

describe("Fix Contrast works in OKLCH", () => {
  it("leaves text alone when it already passes", () => {
    expect(fixContrastOklch("#0f172a", "#FFFFFF", 4.5)).toBe("#0F172A");
  });

  it("keeps the hue of a colored text while it changes lightness", () => {
    for (const [text, bg] of [
      ["#7C86E8", "#FFFFFF"], // light indigo on white
      ["#2A9D8F", "#FFFFFF"],
      ["#F97316", "#FFFFFF"],
      ["#5E6AD2", "#141821"], // indigo on a dark card
    ] as const) {
      const fixed = fixContrastOklch(text, bg, 4.5);
      expect(contrastRatio(fixed, bg, 4.5).passes, `${text} on ${bg}`).toBe(true);
      const before = hexToOklch(text);
      const after = hexToOklch(fixed);
      expect(hueGap(before.h, after.h), `${text} on ${bg}`).toBeLessThanOrEqual(3);
    }
  });

  it("moves lightness away from the background and by the smallest step that passes", () => {
    const onWhite = hexToOklch(fixContrastOklch("#94A3B8", "#FFFFFF", 4.5));
    expect(onWhite.l).toBeLessThan(hexToOklch("#94A3B8").l);
    const onDark = hexToOklch(fixContrastOklch("#475569", "#0B0D12", 4.5));
    expect(onDark.l).toBeGreaterThan(hexToOklch("#475569").l);

    // One step less would not pass: the result is the closest passing color, not black.
    expect(onWhite.l).toBeGreaterThan(20);
  });

  it("returns the best it can, without throwing, when the target cannot be reached", () => {
    const fixed = fixContrastOklch("#777777", "#808080", 22);
    expect(fixed).toMatch(/^#[0-9A-F]{6}$/);
    expect(contrastRatio(fixed, "#808080").ratio).toBeGreaterThan(contrastRatio("#777777", "#808080").ratio);
  });
});

describe("Generate Dark Twin inverts OKLCH lightness", () => {
  it("turns a light palette dark, keeps the brand colors, and keeps the text readable", () => {
    const dark = generateDarkTwin(lightPalette);
    expect(hexToOklch(dark.surface).l).toBeLessThan(20);
    expect(hexToOklch(dark.card).l).toBeLessThan(20);
    expect(contrastRatio(dark.text, dark.card, 4.5).passes).toBe(true);
    expect([dark.primary, dark.secondary, dark.accent]).toEqual([
      lightPalette.primary,
      lightPalette.secondary,
      lightPalette.accent,
    ]);
  });

  it("raises weak text to 4.5:1 on the new card instead of just inverting it", () => {
    // Mid-gray text inverts to mid-gray, which is unreadable on the flipped (now dark) card.
    const weakText: SandboxPalette = { ...lightPalette, text: "#64748B" };
    const dark = generateDarkTwin(weakText);
    expect(contrastRatio(dark.text, dark.card, 4.5).passes).toBe(true);
    expect(dark.text).not.toBe("#64748B");
  });

  it("turns a dark palette light", () => {
    const darkPalette: SandboxPalette = {
      ...lightPalette,
      surface: "#0B0D12",
      card: "#141821",
      text: "#F8FAFC",
    };
    const light = generateDarkTwin(darkPalette);
    expect(hexToOklch(light.surface).l).toBeGreaterThan(75);
    expect(hexToOklch(light.card).l).toBeGreaterThan(75);
    expect(contrastRatio(light.text, light.card, 4.5).passes).toBe(true);
  });

  it("applied twice returns to nearly the original surfaces", () => {
    for (const start of [lightPalette, { ...lightPalette, surface: "#0B0D12", card: "#141821", text: "#F8FAFC" }]) {
      const again = generateDarkTwin(generateDarkTwin(start));
      for (const role of ["surface", "card"] as const) {
        const a = hexToOklch(start[role]);
        const b = hexToOklch(again[role]);
        expect(Math.abs(a.l - b.l), role).toBeLessThanOrEqual(2);
        if (a.c > 0.01) expect(hueGap(a.h, b.h), role).toBeLessThanOrEqual(8);
      }
      expect(contrastRatio(again.text, again.card, 4.5).passes).toBe(true);
    }
  });
});

describe("Shuffle Roles only produces accessible palettes", () => {
  const ratioOnCard = (palette: SandboxPalette, hex: string) => contrastRatio(hex, palette.card).ratio;

  it("reassigns the same three colors to different roles", () => {
    const shuffled = shufflePaletteRoles(lightPalette);
    expect(shuffled).not.toBe(lightPalette);
    expect([shuffled.primary, shuffled.secondary, shuffled.accent].sort()).toEqual(
      [lightPalette.primary, lightPalette.secondary, lightPalette.accent].sort()
    );
    expect([shuffled.primary, shuffled.secondary, shuffled.accent]).not.toEqual([
      lightPalette.primary,
      lightPalette.secondary,
      lightPalette.accent,
    ]);
    expect({ ...shuffled, primary: 0, secondary: 0, accent: 0 }).toEqual({ ...lightPalette, primary: 0, secondary: 0, accent: 0 });
  });

  it("never gives a role a color below that role's minimum ratio on the card", () => {
    // An amber is too faint for the primary role (used as text) but fine as an accent.
    const palette: SandboxPalette = { ...lightPalette, primary: "#1D4ED8", secondary: "#7C3AED", accent: "#CB7610" };
    expect(ratioOnCard(palette, "#CB7610")).toBeLessThan(ROLE_MIN_RATIO.primary);
    let current = palette;
    for (let i = 0; i < 12; i++) {
      current = shufflePaletteRoles(current);
      expect(ratioOnCard(current, current.primary), `primary after ${i + 1}`).toBeGreaterThanOrEqual(ROLE_MIN_RATIO.primary);
      expect(ratioOnCard(current, current.secondary), `secondary after ${i + 1}`).toBeGreaterThanOrEqual(ROLE_MIN_RATIO.secondary);
      expect(ratioOnCard(current, current.accent), `accent after ${i + 1}`).toBeGreaterThanOrEqual(ROLE_MIN_RATIO.accent);
    }
  });

  it("returns the palette unchanged when no reassignment is accessible", () => {
    const faint: SandboxPalette = { ...lightPalette, primary: "#FDE68A", secondary: "#FEF08A", accent: "#FEF9C3" };
    expect(shufflePaletteRoles(faint)).toBe(faint);
  });
});

describe("readable text on a button", () => {
  it("picks the color with the higher contrast", () => {
    expect(readableTextOn("#FACC15")).toBe("#000000"); // yellow
    expect(readableTextOn("#CB7610")).toBe("#000000");
    expect(readableTextOn("#1E3A8A")).toBe("#FFFFFF"); // navy
    expect(readableTextOn("#5E6AD2")).toBe("#FFFFFF"); // the default primary
    for (const bg of ["#FACC15", "#1E3A8A", "#808080", "#00A389", "#F97316"]) {
      const chosen = readableTextOn(bg);
      const other = chosen === "#FFFFFF" ? "#000000" : "#FFFFFF";
      expect(contrastRatio(chosen, bg).ratio, bg).toBeGreaterThanOrEqual(contrastRatio(other, bg).ratio);
    }
  });
});

describe("hexToRgb", () => {
  it("parses 3- and 6-digit hex", () => {
    expect(hexToRgb("#f00")).toEqual([255, 0, 0]);
    expect(hexToRgb("#00A389")).toEqual([0, 163, 137]);
    expect(hexToRgb(" #0b0d12 ")).toEqual([11, 13, 18]);
  });

  it("rejects anything else instead of returning NaN", () => {
    for (const bad of ["", "#", "#12", "#GGGGGG", "12345", "#1234567", "not a color", "#ABCD"]) {
      expect(() => hexToRgb(bad), JSON.stringify(bad)).toThrow(/Invalid hex color/);
    }
  });
});
