import { describe, expect, it } from "vitest";
import vectors from "./oklch-vectors.json";
import { hexToOklch, oklchToHex } from "./oklch";

const hueGap = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

describe("OKLCH in TypeScript agrees with the Rust implementation", () => {
  // oklch-vectors.json is produced by Rust's srgb_to_oklch and checked by a Rust test too, so
  // the two implementations cannot drift apart unnoticed.
  it.each(vectors)("$hex matches the shared vector", ({ hex, l, c, h }) => {
    const got = hexToOklch(hex);
    expect(Math.abs(got.l - l)).toBeLessThanOrEqual(0.06);
    expect(Math.abs(got.c - c)).toBeLessThanOrEqual(0.0015);
    // Hue is meaningless for grays, so it is only compared when there is real chroma.
    if (c >= 0.02) expect(hueGap(got.h, h)).toBeLessThanOrEqual(0.3);
  });

  it("converts back to the same color", () => {
    for (const { hex } of vectors) {
      const back = channels(oklchToHex(hexToOklch(hex)));
      const want = channels(hex);
      back.forEach((v, i) => expect(Math.abs(v - want[i]), hex).toBeLessThanOrEqual(1));
    }
  });
});

describe("oklchToHex", () => {
  it("clamps lightness to black and white", () => {
    expect(oklchToHex({ l: 0, c: 0.2, h: 30 })).toBe("#000000");
    expect(oklchToHex({ l: 100, c: 0.2, h: 30 })).toBe("#FFFFFF");
    expect(oklchToHex({ l: -20, c: 0.1, h: 30 })).toBe("#000000");
    expect(oklchToHex({ l: 140, c: 0.1, h: 30 })).toBe("#FFFFFF");
  });

  it("brings an out-of-gamut color into sRGB by reducing chroma, keeping lightness and hue", () => {
    const hex = oklchToHex({ l: 60, c: 0.4, h: 150 });
    expect(hex).toMatch(/^#[0-9A-F]{6}$/);
    const mapped = hexToOklch(hex);
    expect(mapped.c).toBeLessThan(0.4);
    expect(hueGap(mapped.h, 150)).toBeLessThanOrEqual(3);
    expect(Math.abs(mapped.l - 60)).toBeLessThanOrEqual(1.5);
  });

  it("rejects a malformed hex instead of returning NaN", () => {
    for (const bad of ["", "#12", "#GGGGGG", "12345", "#1234567"]) {
      expect(() => hexToOklch(bad), bad).toThrow(/Invalid hex color/);
    }
  });
});
