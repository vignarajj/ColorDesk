import { test, expect } from "vitest";
import { named, colorName, mix, gradientCSS } from "./mixing";
import { output } from "./engine";
test("names basic and generated colors, including neutral tones", () => {
  expect(colorName("#ff0000")).toBe("Red");
  expect(colorName("#808080")).toBe("Gray");
  expect(colorName("#FFDB99")).toBe("Honey Peach");
  expect(colorName("#00FFFE")).toContain("Cyan");
});
test("legacy defaults update when recolored, custom names remain intact", () => {
  const legacy = named({ hex: "#000000", name: "Color 1", lock: true });
  expect(legacy.name).toBe("Black");
  expect(named({ ...legacy, hex: "#FFFFFF" })).toEqual({
    hex: "#FFFFFF",
    name: "White",
    lock: true,
    auto: true,
  });
  expect(named({ hex: "#FFFFFF", name: "Brand" }).name).toBe("Brand");
  expect(named({ hex: "#FFFFFF", name: "Color 1", auto: false }).name).toBe(
    "Color 1",
  );
  const css = output([legacy, named({ hex: "#000000" })], "css");
  expect(css).toContain("--black-2:");
});
test.each(["srgb", "oklab"])(
  "%s blend preserves endpoints and symmetry",
  (space) => {
    const a = "#FF0000",
      b = "#0000FF";
    expect(mix(a, b, 0, space)).toBe(a);
    expect(mix(a, b, 100, space)).toBe(b);
    expect(mix(a, b, 25, space)).toBe(mix(b, a, 75, space));
    expect(mix(a, b, 50, space)).toBe(space === "srgb" ? "#800080" : "#8C53A2");
  },
);
test("CSS includes adjustable midpoint, angle and appropriate shape", () => {
  const stops = ["#FF0000", "#800080", "#0000FF"];
  expect(gradientCSS("linear", 90, stops)).toBe(
    "linear-gradient(90deg, #FF0000, #800080, #0000FF)",
  );
  expect(gradientCSS("radial", 90, stops)).toContain("radial-gradient(circle,");
  expect(gradientCSS("conic", 15, stops)).toContain(
    "conic-gradient(from 15deg,",
  );
});
