import { gradientCss, orderedStops, readGradient } from "../lib/gradient";
import { useEffect, useRef, useState } from "react";
import type { GradientStop, PickedColorState, SaveResult } from "../components/PickerView";
import { getColorInfo, hasRealColorValues } from "../lib/colorInfo";
import { isSwatchSaved, saveSwatch, type SwatchRecord } from "../lib/db";
import { isHex6 } from "../lib/hex";
import { logFromUi } from "../lib/log";
import { hexToWheel, WheelPosition } from "../lib/wheel";
import type { ReportError } from "./useSettings";

const START_HEX = "#00A389";

/** What the backend returns for a color picked from the screen. */
interface ScreenPick {
  hex: string;
  oklchCss: string;
  displayP3Css: string;
  isWideGamut: boolean;
  sourceApp?: string;
  bundleId?: string;
}

/**
 * The Picker tab's state: the current color, the gradient (its stops, angle and the stop being edited),
 * how they are derived from each other, and saving them as swatches. `reportError` shows a failure and
 * `clearError` clears the last one before a save.
 */
export function usePickerState(reportError: ReportError, clearError: (action?: string) => void) {
  const [pickedColor, setPickedColor] = useState<PickedColorState>({
    hex: START_HEX,
    oklchCss: "",
    displayP3Css: "",
    wheel: hexToWheel(START_HEX),
    isWideGamut: false,
    name: "Persian Green",
    gradientName: "Diagonal Aurora Surge",
  });
  const [stops, setStops] = useState<GradientStop[]>([
    { hex: START_HEX, position: 0 },
    { hex: "#14D8C4", position: 48 },
    { hex: "#43F7EE", position: 100 },
  ]);
  const [angleDeg, setAngleDeg] = useState<number>(135);
  const [activeStopIdx, setActiveStopIdx] = useState<number | null>(null);
  // Whether the current color is already in the saved swatches (the bookmark is filled when it is).
  const [currentSaved, setCurrentSaved] = useState(false);

  // The latest stops and angle, for work that finishes after an await (a screen pick takes as long as
  // the person takes) and must not act on the values from when it started.
  const stopsRef = useRef(stops);
  stopsRef.current = stops;
  const angleRef = useRef(angleDeg);
  angleRef.current = angleDeg;

  // The current color and the newest look-up, so that a slow answer for an old color is ignored.
  const hexRef = useRef(pickedColor.hex);
  hexRef.current = pickedColor.hex;
  const savedLookupRef = useRef(0);

  const refreshSaved = async () => {
    const lookup = ++savedLookupRef.current;
    let saved = false;
    try {
      saved = await isSwatchSaved(hexRef.current);
    } catch {
      // The bookmark just stays empty; saving reports a database problem itself.
    }
    if (lookup === savedLookupRef.current) setCurrentSaved(saved);
  };

  // A save (or a pick, which saves by itself) settles the question for that color without a look-up.
  const markSaved = (hex: string) => {
    if (hex.toUpperCase() !== hexRef.current.toUpperCase()) return;
    savedLookupRef.current += 1;
    setCurrentSaved(true);
  };

  // Looks the color up shortly after it stops changing, so dragging the wheel does not query on every move.
  useEffect(() => {
    const timer = setTimeout(() => void refreshSaved(), 100);
    return () => clearTimeout(timer);
  }, [pickedColor.hex]);

  // Fills in OKLCH and Display-P3 for a color whose values are not known yet. Skipped if the
  // color changed meanwhile or real values (such as the sampler's own) are already in place.
  const applyColorInfo = async (hex: string) => {
    if (!isHex6(hex)) return;
    try {
      // Read the fields here, inside the try, so a malformed response cannot throw during render.
      const { oklchCss, displayP3Css } = await getColorInfo(hex);
      setPickedColor((curr) =>
        curr.hex === hex && !curr.oklchCss ? { ...curr, oklchCss, displayP3Css } : curr
      );
    } catch {
      // Left blank; the pills show a placeholder and saving reports the failure.
    }
  };

  // Values to store with a swatch: the ones already known, otherwise derived now.
  const colorValuesFor = async (
    hex: string,
    known?: { oklchCss: string; displayP3Css: string }
  ) => {
    if (known?.oklchCss && known.displayP3Css) return known;
    const info = await getColorInfo(hex);
    return { oklchCss: info.oklchCss, displayP3Css: info.displayP3Css };
  };

  useEffect(() => {
    void applyColorInfo(START_HEX);
  }, []);

  const resolveOfflineName = async (hex: string, fallback: string) => {
    if (!isHex6(hex)) return fallback;
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const named = await invoke<{ name: string }>("name_color_offline", { hex });
      return named.name;
    } catch {
      return fallback;
    }
  };

  const storyId = useRef(0);
  const updateGradientStory = async (nextStops: GradientStop[], nextAngle: number) => {
    const id = ++storyId.current;
    if (nextStops.length < 2) return;
    nextStops = orderedStops(nextStops);
    const startHex = nextStops[0].hex;
    const endHex = nextStops[nextStops.length - 1].hex;
    // Stop hex fields hold whatever is being typed; only send complete colors to Rust.
    if (!isHex6(startHex) || !isHex6(endHex)) return;
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const story = await invoke<string>("describe_gradient", {
        startHex,
        endHex,
        angleDeg: nextAngle,
      });
      if (id === storyId.current) setPickedColor((prev) => ({ ...prev, gradientName: story }));
    } catch {
      // Keep existing story in non-Tauri env
    }
  };

  /** The stops are replaced, and the gradient's story follows. The story is asked for here, never from
   * inside a state updater, which React may run twice. */
  const replaceStops = (next: GradientStop[], angle: number = angleRef.current) => {
    setStops(next);
    void updateGradientStory(next, angle);
  };

  const changeStops = (next: GradientStop[]) => replaceStops(next, angleDeg);

  const changeAngle = (deg: number) => {
    setAngleDeg(deg);
    void updateGradientStory(stops, deg);
  };

  const handleColorChange = (hex: string, wheel?: WheelPosition) => {
    // Old OKLCH/P3 belong to the previous color, so clear them until the new ones arrive.
    setPickedColor((prev) => ({
      ...prev,
      hex,
      wheel: wheel ?? hexToWheel(hex),
      oklchCss: "",
      displayP3Css: "",
      isWideGamut: false,
      // The app a loupe pick came from describes that pick, not the color the wheel moved on to.
      sourceApp: undefined,
    }));
    void applyColorInfo(hex);
    void resolveOfflineName(hex, pickedColor.name).then((resolved) => {
      setPickedColor((curr) => (curr.hex === hex ? { ...curr, name: resolved } : curr));
    });
  };

  const invokePickColor = async (stopIdxToUpdate: number | null = activeStopIdx) => {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const result = await invoke<ScreenPick | null>("pick_screen_color");
      // A completed or cancelled retry resolves only the previous sampler error.
      clearError("pick a color");
      if (result) {
        const resolvedName = await resolveOfflineName(result.hex, pickedColor.name);
        setPickedColor((prev) => ({
          ...prev,
          hex: result.hex,
          oklchCss: result.oklchCss,
          displayP3Css: result.displayP3Css,
          wheel: hexToWheel(result.hex),
          isWideGamut: result.isWideGamut,
          name: resolvedName,
          sourceApp: result.sourceApp ?? undefined,
        }));
        hexRef.current = result.hex;
        if (stopIdxToUpdate !== null) {
          replaceStops(
            stopsRef.current.map((s, i) => (i === stopIdxToUpdate ? { ...s, hex: result.hex } : s))
          );
        }
        try {
          await saveSwatch({
            hex: result.hex,
            oklch: result.oklchCss,
            displayP3: result.displayP3Css,
            isWideGamut: result.isWideGamut,
            name: resolvedName,
            sourceApp: result.sourceApp ?? undefined,
            bundleId: result.bundleId ?? undefined,
            kind: "solid",
          });
          markSaved(result.hex);
        } catch (err) {
          reportError("save the picked color", err);
        }
      }
      return result;
    } catch (err) {
      // The loupe failing (as opposed to being cancelled, which is a null result) is shown and logged.
      reportError("pick a color", err);
      void logFromUi("error", "pick-color", err);
      return null;
    }
  };

  /** Picks a color from the screen into the stop being edited, if there is one. */
  const pickScreenColor = async () => {
    await invokePickColor(activeStopIdx);
  };

  const addStopFromScreen = async () => {
    const result = await invokePickColor(null);
    if (!result) return;
    replaceStops(
      [...stopsRef.current, { hex: result.hex, position: 100 }].map((s, idx, arr) => ({
        ...s,
        position: Math.round((idx / Math.max(arr.length - 1, 1)) * 100),
      }))
    );
  };

  const saveCurrentSwatch = async (): Promise<SaveResult> => {
    clearError();
    try {
      const values = await colorValuesFor(pickedColor.hex, pickedColor);
      const outcome = await saveSwatch({
        hex: pickedColor.hex,
        oklch: values.oklchCss,
        displayP3: values.displayP3Css,
        isWideGamut: pickedColor.isWideGamut,
        name: pickedColor.name,
        sourceApp: pickedColor.sourceApp ?? "Manual",
        kind: "solid",
      });
      markSaved(pickedColor.hex);
      return outcome;
    } catch (err) {
      reportError("save the swatch", err);
      return "failed";
    }
  };

  const saveCurrentGradient = async (): Promise<SaveResult> => {
    clearError();
    const css = gradientCss(stops, angleDeg);
    if (!css) {
      reportError("save the gradient", new Error("Use six hex digits per stop."));
      return "failed";
    }
    try {
      const firstHex = orderedStops(stops)[0].hex;
      const values = await colorValuesFor(firstHex);
      return await saveSwatch({
        hex: firstHex,
        oklch: values.oklchCss,
        displayP3: values.displayP3Css,
        isWideGamut: false,
        name: pickedColor.gradientName,
        sourceApp: "Gradient",
        kind: "gradient",
        gradientCss: css,
      });
    } catch (err) {
      reportError("save the gradient", err);
      return "failed";
    }
  };

  /** Makes a saved swatch the current color. Real stored values are kept; rows saved with
   * placeholders are re-derived. */
  const selectSwatch = (swatch: SwatchRecord) => {
    const gradient = swatch.kind === "gradient" ? readGradient(swatch.gradientCss ?? "") : null;
    if (swatch.kind === "gradient" && !gradient) {
      reportError("open the gradient", new Error("The saved stops are invalid."));
      return;
    }
    setActiveStopIdx(null);
    if (gradient) {
      storyId.current++;
      setAngleDeg(gradient.angle);
      setStops(gradient.stops);
    }
    const hex = gradient?.stops[0].hex ?? swatch.hex;
    const stored = hex === swatch.hex && hasRealColorValues(swatch);
    setPickedColor((prev) => ({
      ...prev,
      hex,
      gradientName: gradient ? swatch.name : prev.gradientName,
      name: swatch.name,
      isWideGamut: swatch.isWideGamut,
      sourceApp: swatch.sourceApp,
      wheel: hexToWheel(hex),
      oklchCss: stored ? swatch.oklch : "",
      displayP3Css: stored ? swatch.displayP3 : "",
    }));
    if (!stored) void applyColorInfo(hex);
  };

  return {
    pickedColor,
    stops,
    angleDeg,
    activeStopIdx,
    setActiveStopIdx,
    changeAngle,
    changeStops,
    handleColorChange,
    pickScreenColor,
    addStopFromScreen,
    saveCurrentSwatch,
    saveCurrentGradient,
    selectSwatch,
    currentSaved,
    refreshSaved,
  };
}
