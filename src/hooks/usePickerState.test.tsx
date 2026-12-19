import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { usePickerState } from "./usePickerState";
import type { SwatchRecord } from "../lib/db";

const state = vi.hoisted(() => ({
  handlers: {} as Record<string, (args: Record<string, unknown>) => unknown>,
  stories: [] as Array<{ startHex: string; endHex: string; angleDeg: number }>,
  saved: [] as unknown[],
  saveResult: "saved" as "saved" | "duplicate" | Error,
  savedHexes: new Set<string>(),
  savedChecks: [] as string[],
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (command: string, args: Record<string, unknown> = {}) => {
    const handler = state.handlers[command];
    if (!handler) throw new Error(`unexpected ${command}`);
    return handler(args);
  }),
}));

vi.mock("../lib/db", () => ({
  saveSwatch: vi.fn(async (swatch: unknown) => {
    state.saved.push(swatch);
    if (state.saveResult instanceof Error) throw state.saveResult;
    // Like the real table: a saved (or already saved) solid color is found by the look-up afterwards.
    const { hex, kind } = swatch as { hex: string; kind: string };
    if (kind === "solid") state.savedHexes.add(hex);
    return state.saveResult;
  }),
  isSwatchSaved: vi.fn(async (hex: string) => {
    state.savedChecks.push(hex);
    return state.savedHexes.has(hex);
  }),
}));

const info = (hex: string) => ({
  hex,
  oklch: [50, 0.1, 100],
  oklchCss: `oklch(for ${hex})`,
  displayP3: [0.5, 0.5, 0.5],
  displayP3Css: `color(display-p3 for ${hex})`,
});

const pick = (hex: string) => ({
  hex,
  oklchCss: `oklch(picked ${hex})`,
  displayP3Css: `color(display-p3 picked ${hex})`,
  isWideGamut: false,
  sourceApp: "Figma",
  bundleId: "com.figma.Desktop",
});

// The saved look-up waits 100 ms for the color to stop changing.
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 160)); });

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

function setup() {
  const reportError = vi.fn();
  const clearError = vi.fn();
  const view = renderHook(() => usePickerState(reportError, clearError), { wrapper: StrictMode });
  return { ...view, reportError, clearError };
}

beforeEach(() => {
  state.stories = [];
  state.saved = [];
  state.saveResult = "saved";
  state.savedHexes = new Set();
  state.savedChecks = [];
  state.handlers = {
    color_info: (args) => info(String(args.hex)),
    name_color_offline: (args) => ({ name: `Name of ${args.hex}` }),
    describe_gradient: (args) => {
      state.stories.push(args as { startHex: string; endHex: string; angleDeg: number });
      return `Story ${state.stories.length}`;
    },
    pick_screen_color: () => pick("#FF0000"),
  };
});

describe("usePickerState: the gradient", () => {
  it("adds a stop from the screen, spreads the positions, and asks for the story once", async () => {
    const { result } = setup();
    await flush();
    state.stories.length = 0;

    await act(() => result.current.addStopFromScreen());
    await flush();

    expect(result.current.stops.map((s) => s.hex)).toEqual(["#00A389", "#14D8C4", "#43F7EE", "#FF0000"]);
    expect(result.current.stops.map((s) => s.position)).toEqual([0, 33, 67, 100]);
    expect(state.stories).toHaveLength(1);
    expect(state.stories[0].endHex).toBe("#FF0000");
    expect(result.current.pickedColor.gradientName).toBe("Story 1");
  });

  it("picks into the active stop only, and asks for the story once", async () => {
    const { result } = setup();
    await flush();
    act(() => result.current.setActiveStopIdx(1));
    state.stories.length = 0;

    await act(() => result.current.pickScreenColor());
    await flush();

    expect(result.current.stops.map((s) => s.hex)).toEqual(["#00A389", "#FF0000", "#43F7EE"]);
    expect(state.stories).toHaveLength(1);
    expect(result.current.pickedColor.hex).toBe("#FF0000");
    expect(result.current.pickedColor.sourceApp).toBe("Figma");
  });

  it("applies a pick that finishes late to the stops as they are by then", async () => {
    let finish: (value: unknown) => void = () => {};
    let started = false;
    state.handlers.pick_screen_color = () => new Promise((resolve) => { started = true; finish = resolve; });
    const { result } = setup();
    await flush();
    act(() => result.current.setActiveStopIdx(2));

    let picking: Promise<void> = Promise.resolve();
    act(() => { picking = result.current.pickScreenColor(); });
    // While the loupe is open the person edits another stop.
    await flush();
    expect(started).toBe(true); // the loupe is open
    act(() => result.current.changeStops(result.current.stops.map((s, i) => (i === 0 ? { ...s, hex: "#112233" } : s))));
    await act(async () => { finish(pick("#FF0000")); await picking; });
    await flush();

    expect(result.current.stops.map((s) => s.hex)).toEqual(["#112233", "#14D8C4", "#FF0000"]);
  });

  it("does nothing to the stops when the pick is cancelled", async () => {
    state.handlers.pick_screen_color = () => null;
    const { result } = setup();
    await flush();
    act(() => result.current.setActiveStopIdx(0));
    const before = result.current.stops;
    await act(() => result.current.pickScreenColor());
    expect(result.current.stops).toEqual(before);
    expect(state.saved).toEqual([]);
  });

  it("asks for the story with the new angle", async () => {
    const { result } = setup();
    await flush();
    state.stories.length = 0;
    act(() => result.current.changeAngle(45));
    await flush();
    expect(result.current.angleDeg).toBe(45);
    expect(state.stories).toEqual([{ startHex: "#00A389", endHex: "#43F7EE", angleDeg: 45 }]);
  });

  it("does not ask for a story while a stop's color is half typed", async () => {
    const { result } = setup();
    await flush();
    state.stories.length = 0;
    act(() => result.current.changeStops(result.current.stops.map((s, i) => (i === 0 ? { ...s, hex: "#00A" } : s))));
    await flush();
    expect(state.stories).toEqual([]);
  });
});

describe("usePickerState: the current color", () => {
  it("fills in OKLCH and Display-P3 for the starting color", async () => {
    const { result } = setup();
    await flush();
    expect(result.current.pickedColor.oklchCss).toBe("oklch(for #00A389)");
  });

  it("clears the old values and names the new color when it changes", async () => {
    const { result } = setup();
    await flush();
    act(() => result.current.handleColorChange("#123456", { h: 210, s: 60 }));
    expect(result.current.pickedColor.oklchCss).toBe("");
    await flush();
    expect(result.current.pickedColor).toMatchObject({
      hex: "#123456",
      oklchCss: "oklch(for #123456)",
      name: "Name of #123456",
      wheel: { h: 210, s: 60 },
    });
  });

  it("keeps stored values for a saved swatch and re-derives placeholder ones", async () => {
    const { result } = setup();
    await flush();
    const real: SwatchRecord = { hex: "#FF0000", oklch: "oklch(63% 0.26 29)", displayP3: "color(display-p3 1 0 0)", isWideGamut: true, name: "Red", kind: "solid" };
    act(() => result.current.selectSwatch(real));
    expect(result.current.pickedColor).toMatchObject({ hex: "#FF0000", oklchCss: "oklch(63% 0.26 29)", isWideGamut: true });

    const placeholder: SwatchRecord = { ...real, hex: "#123456", oklch: "oklch(60% 0.15 200)", displayP3: "color(display-p3)", isWideGamut: false };
    act(() => result.current.selectSwatch(placeholder));
    expect(result.current.pickedColor.oklchCss).toBe("");
    await flush();
    expect(result.current.pickedColor.oklchCss).toBe("oklch(for #123456)");
  });
});

describe("usePickerState: saving", () => {
  it("saves the color with its derived values and reports what the save did", async () => {
    const { result, clearError } = setup();
    await flush();
    state.saveResult = "saved";
    expect(await act(() => result.current.saveCurrentSwatch())).toBe("saved");
    expect(clearError).toHaveBeenCalled();
    expect(state.saved[0]).toMatchObject({ hex: "#00A389", oklch: "oklch(for #00A389)", sourceApp: "Manual", kind: "solid" });

    state.saveResult = "duplicate";
    expect(await act(() => result.current.saveCurrentSwatch())).toBe("duplicate");
  });

  it("saves the gradient with its CSS and first stop", async () => {
    const { result } = setup();
    await flush();
    await act(() => result.current.saveCurrentGradient());
    expect(state.saved[0]).toMatchObject({
      hex: "#00A389",
      kind: "gradient",
      sourceApp: "Gradient",
      gradientCss: "linear-gradient(135deg, #00A389 0%, #14D8C4 48%, #43F7EE 100%)",
    });
  });

  describe("the source app", () => {
    it("is the app the loupe picked from, for the pick itself", async () => {
      const { result } = setup();
      await flush();
      await act(() => result.current.pickScreenColor());
      expect(result.current.pickedColor.sourceApp).toBe("Figma");
      expect(state.saved[0]).toMatchObject({ hex: "#FF0000", sourceApp: "Figma" });
    });

    it("is dropped when the color is changed afterwards, since it no longer describes that color", async () => {
      const { result } = setup();
      await flush();
      await act(() => result.current.pickScreenColor());
      act(() => result.current.handleColorChange("#112233"));
      expect(result.current.pickedColor.sourceApp).toBeUndefined();
    });

    it("saves a color chosen after a pick as Manual, not with the app of the pick", async () => {
      const { result } = setup();
      await flush();
      await act(() => result.current.pickScreenColor());
      act(() => result.current.handleColorChange("#112233"));
      await flush();
      await act(() => result.current.saveCurrentSwatch());
      expect(state.saved[1]).toMatchObject({ hex: "#112233", sourceApp: "Manual" });
    });

    it("saves a gradient as Gradient, not with the app one of its stops was picked from", async () => {
      const { result } = setup();
      await flush();
      act(() => result.current.setActiveStopIdx(1));
      await act(() => result.current.pickScreenColor());
      await flush();
      await act(() => result.current.saveCurrentGradient());
      expect(state.saved[1]).toMatchObject({ kind: "gradient", sourceApp: "Gradient" });
    });
  });

  it("reports a failed save and returns failed", async () => {
    const { result, reportError } = setup();
    await flush();
    state.saveResult = new Error("disk full");
    expect(await act(() => result.current.saveCurrentSwatch())).toBe("failed");
    expect(reportError).toHaveBeenCalledWith("save the swatch", expect.any(Error));
  });

  it("reports when the color values cannot be derived and saves nothing", async () => {
    const { result, reportError } = setup();
    await flush();
    state.handlers.color_info = () => { throw new Error("color service unavailable"); };
    act(() => result.current.handleColorChange("#654321"));
    await flush();
    state.saved.length = 0;
    expect(await act(() => result.current.saveCurrentSwatch())).toBe("failed");
    expect(reportError).toHaveBeenCalled();
    expect(state.saved).toEqual([]);
  });
});

describe("usePickerState: whether the current color is saved", () => {
  it("starts empty and looks the color up in the saved swatches", async () => {
    const { result } = setup();
    await settle();
    expect(result.current.currentSaved).toBe(false);
    expect(state.savedChecks).toContain("#00A389");
  });

  it("is true when the color is already saved", async () => {
    state.savedHexes = new Set(["#00A389"]);
    const { result } = setup();
    await settle();
    expect(result.current.currentSaved).toBe(true);
  });

  it("becomes true after saving", async () => {
    const { result } = setup();
    await settle();
    state.saveResult = "saved";
    await act(() => result.current.saveCurrentSwatch());
    expect(result.current.currentSaved).toBe(true);
  });

  it("becomes true after learning the color was already saved", async () => {
    const { result } = setup();
    await settle();
    state.saveResult = "duplicate";
    await act(() => result.current.saveCurrentSwatch());
    expect(result.current.currentSaved).toBe(true);
  });

  it("stays false when the save fails", async () => {
    const { result } = setup();
    await settle();
    state.saveResult = new Error("disk full");
    await act(() => result.current.saveCurrentSwatch());
    expect(result.current.currentSaved).toBe(false);
  });

  it("follows the color: true for a saved one, false for a new one", async () => {
    state.savedHexes = new Set(["#112233"]);
    const { result } = setup();
    await settle();
    expect(result.current.currentSaved).toBe(false);
    act(() => result.current.handleColorChange("#112233"));
    await settle();
    expect(result.current.currentSaved).toBe(true);
    act(() => result.current.handleColorChange("#445566"));
    await settle();
    expect(result.current.currentSaved).toBe(false);
  });

  it("is true right after a screen pick, which saves the color by itself", async () => {
    state.handlers.pick_screen_color = () => pick("#ABCDEF");
    const { result } = setup();
    await settle();
    await act(() => result.current.pickScreenColor());
    await settle();
    expect(result.current.pickedColor.hex).toBe("#ABCDEF");
    expect(result.current.currentSaved).toBe(true);
  });

  it("is true after picking the very color already shown, which changes nothing else but still saves it", async () => {
    state.handlers.pick_screen_color = () => pick("#00A389");
    const { result } = setup();
    await settle();
    expect(result.current.currentSaved).toBe(false);
    await act(() => result.current.pickScreenColor());
    await settle();
    expect(result.current.pickedColor.hex).toBe("#00A389");
    expect(result.current.currentSaved).toBe(true);
  });

  it("looks again when asked, for a swatch deleted elsewhere", async () => {
    state.savedHexes = new Set(["#00A389"]);
    const { result } = setup();
    await settle();
    expect(result.current.currentSaved).toBe(true);
    state.savedHexes = new Set();
    await act(() => result.current.refreshSaved());
    expect(result.current.currentSaved).toBe(false);
  });
});
