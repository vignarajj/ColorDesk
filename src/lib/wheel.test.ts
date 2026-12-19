import { describe, expect, it } from "vitest";
import { hexToWheel, hslToHex } from "./wheel";

describe("hslToHex", () => {
  it("converts the primaries and neutrals", () => {
    expect(hslToHex(0, 100, 50)).toBe("#FF0000");
    expect(hslToHex(120, 100, 50)).toBe("#00FF00");
    expect(hslToHex(240, 100, 50)).toBe("#0000FF");
    expect(hslToHex(0, 0, 100)).toBe("#FFFFFF");
    expect(hslToHex(0, 0, 0)).toBe("#000000");
  });
});

describe("hexToWheel", () => {
  it("places a color at its own hue and saturation", () => {
    expect(hexToWheel("#FF0000")).toEqual({ h: 0, s: 100 });
    expect(hexToWheel("#00FF00")).toEqual({ h: 120, s: 100 });
    expect(hexToWheel("#0000FF")).toEqual({ h: 240, s: 100 });
  });

  it("puts neutral colors at the center", () => {
    expect(hexToWheel("#808080").s).toBe(0);
    expect(hexToWheel("#FFFFFF").s).toBe(0);
    expect(hexToWheel("#000000").s).toBe(0);
  });

  it("round-trips a wheel position through hslToHex at the wheel's fixed lightness", () => {
    for (const [h, s] of [
      [30, 60],
      [190, 80],
      [300, 40],
    ]) {
      const back = hexToWheel(hslToHex(h, s, 52));
      expect(Math.abs(back.h - h)).toBeLessThanOrEqual(2);
      expect(Math.abs(back.s - s)).toBeLessThanOrEqual(2);
    }
  });

  it("falls back to the center for unparseable input", () => {
    expect(hexToWheel("not a color")).toEqual({ h: 0, s: 0 });
    expect(hexToWheel("")).toEqual({ h: 0, s: 0 });
  });
});
