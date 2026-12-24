import { test, expect } from "vitest";
import { output, decode, dominant, scheme, theme, valid } from "./engine";
import { contrastRatio } from "../src/lib/contrast";
const tokens = [
  { name: "Rose", hex: "#F89070" },
  { name: "Rose", hex: "#554433" },
];
test("DTCG round trip keeps distinct slug names and opaque sRGB values", () => {
  const json = output(tokens, "Figma");
  expect(JSON.parse(json).rose.$value.components).toEqual([
    248 / 255,
    144 / 255,
    112 / 255,
  ]);
  expect(decode(json)).toEqual([
    { name: "rose", hex: "#F89070" },
    { name: "rose-2", hex: "#554433" },
  ]);
  expect(() => decode(json.replace('"alpha": 1', '"alpha": 0.5'))).toThrow();
});
test("opaque pixels dominate and near duplicates merge", () =>
  expect(
    dominant([
      1, 2, 3, 0, 255, 255, 255, 255, 252, 251, 251, 255, 1, 2, 3, 255,
    ]),
  ).toEqual(["#FEFDFD", "#010203"]));
test("all harmonies and themes emit hex colors with legible primary text", () => {
  for (const name of ["Analogous", "Shades", "Triadic", "Complementary"]) {
    const colors = scheme("#FF8855", name, 5);
    expect(colors.every(valid)).toBe(true);
    for (const mode of [true, false]) {
      const t = theme(colors, mode);
      expect(contrastRatio(t.onPrimary, t.primary).passes).toBe(true);
      expect(contrastRatio(t.primary, t.surface).passes).toBe(true);
    }
  }
});
test("exports all targets and parses CSS back", () => {
  for (const f of [
    "css",
    "tailwind-v4",
    "swiftui",
    "flutter",
    "Compose",
    "Figma",
  ])
    expect(output(tokens, f)).toBeTruthy();
  expect(decode(output(tokens, "css")).map((t) => t.hex)).toEqual(
    tokens.map((t) => t.hex),
  );
});
