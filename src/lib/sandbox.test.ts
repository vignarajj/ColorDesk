import { describe, expect, it } from "vitest";
import { contrastRatio, generateDarkTwin, type SandboxPalette } from "./contrast";
import { hexToOklch } from "./oklch";
import { createSandbox, currentPalette, decodeSandbox, editCurrent, rebuildDark, showMode } from "./sandbox";

const light: SandboxPalette = {
  surface: "#F1F5F9",
  card: "#FFFFFF",
  text: "#0F172A",
  primary: "#4353FF",
  secondary: "#00A389",
  accent: "#FF6B57",
};
const darkBrand: SandboxPalette = { ...light, surface: "#0B0D12", card: "#141821", text: "#F8FAFC" };

describe("a sandbox has a light side and a dark side", () => {
  it("starts from a light palette: it is the light side, its twin is the dark side, and light is shown", () => {
    const state = createSandbox(light);
    expect(state.mode).toBe("light");
    expect(state.light).toEqual(light);
    expect(state.dark).toEqual(generateDarkTwin(light));
    expect(hexToOklch(state.dark.surface).l).toBeLessThan(25);
  });

  it("starts from a dark palette: it is the dark side, and dark is shown", () => {
    const state = createSandbox(darkBrand);
    expect(state.mode).toBe("dark");
    expect(state.dark).toEqual(darkBrand);
    expect(hexToOklch(state.light.surface).l).toBeGreaterThan(75);
    expect(contrastRatio(state.light.text, state.light.card, 4.5).passes).toBe(true);
  });

  it("shows the palette of the side being viewed", () => {
    const state = createSandbox(light);
    expect(currentPalette(state)).toEqual(state.light);
    expect(currentPalette(showMode(state, "dark"))).toEqual(state.dark);
  });

  it("switching sides changes nothing but the side, and coming back gives the same light palette", () => {
    const state = createSandbox(light);
    const there = showMode(state, "dark");
    expect(there).toEqual({ ...state, mode: "dark" });
    expect(showMode(there, "light")).toEqual(state);
  });
});

describe("editing the palette on screen", () => {
  it("changes surface, card and text on the side being viewed only", () => {
    const state = createSandbox(light);
    const edited = editCurrent(state, { ...light, text: "#000000", surface: "#EEEEEE" });
    expect(edited.light.text).toBe("#000000");
    expect(edited.light.surface).toBe("#EEEEEE");
    expect(edited.dark).toEqual(state.dark);

    const inDark = editCurrent(showMode(state, "dark"), { ...state.dark, text: "#FFFFFF" });
    expect(inDark.dark.text).toBe("#FFFFFF");
    expect(inDark.light).toEqual(state.light);
  });

  it("gives the brand colors to both sides, whichever is being viewed", () => {
    const state = createSandbox(light);
    const fromLight = editCurrent(state, { ...light, primary: "#111111", secondary: "#222222", accent: "#333333" });
    for (const side of [fromLight.light, fromLight.dark]) {
      expect([side.primary, side.secondary, side.accent]).toEqual(["#111111", "#222222", "#333333"]);
    }
    const fromDark = editCurrent(showMode(state, "dark"), { ...state.dark, primary: "#444444" });
    expect([fromDark.light.primary, fromDark.dark.primary]).toEqual(["#444444", "#444444"]);
  });
});

describe("Generate Dark Twin", () => {
  it("rebuilds the dark side from the light side, shows it, and drops edits made to the old dark side", () => {
    const state = editCurrent(showMode(createSandbox(light), "dark"), {
      ...createSandbox(light).dark,
      text: "#FFFFFF",
    });
    const rebuilt = rebuildDark(state);
    expect(rebuilt.mode).toBe("dark");
    expect(rebuilt.light).toEqual(state.light);
    expect(rebuilt.dark).toEqual(generateDarkTwin(state.light));
  });
});

describe("reading a stored theme", () => {
  it("restores both sides and the side that was shown", () => {
    const state = showMode(createSandbox(light), "dark");
    expect(decodeSandbox(JSON.stringify(state))).toEqual(state);
  });

  it("makes a sandbox of a theme saved as one palette, as older versions did", () => {
    expect(decodeSandbox(JSON.stringify(light))).toEqual(createSandbox(light));
  });

  it("gives nothing for text that is not a theme", () => {
    const state = createSandbox(light);
    const bad = [
      "not json",
      "null",
      "[]",
      "{}",
      JSON.stringify({ ...light, surface: "blue" }),
      JSON.stringify({ ...light, text: undefined }),
      JSON.stringify({ ...state, mode: "sepia" }),
      JSON.stringify({ ...state, dark: { ...state.dark, card: "#12" } }),
      JSON.stringify({ light: state.light, mode: "light" }),
    ];
    for (const text of bad) expect(decodeSandbox(text), text).toBeNull();
  });

  it("normalizes hex case and ignores extra fields", () => {
    const loud = { ...light, surface: "#f1f5f9", extra: 1 };
    expect(decodeSandbox(JSON.stringify(loud))).toEqual(createSandbox(light));
  });
});
