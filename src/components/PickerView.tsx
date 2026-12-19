import { gradientCss } from "../lib/gradient";
import { isHex6 } from "../lib/hex";
import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Bookmark, Check, Copy, Pipette, Plus, Sparkles } from "lucide-react";
import { copyTextReliable } from "../lib/clipboard";
import { plainTextField } from "../lib/textInput";
import { hslToHex, WheelPosition } from "../lib/wheel";

export interface GradientStop {
  hex: string;
  position: number;
}

/** What a save did: "duplicate" means an identical swatch was saved moments ago. */
export type SaveResult = "saved" | "duplicate" | "failed";

export interface PickedColorState {
  hex: string;
  /** CSS text for the current hex; empty until it has been derived (or if that failed). */
  oklchCss: string;
  displayP3Css: string;
  /** Where the wheel thumb sits; independent of OKLCH because the wheel is HSL. */
  wheel: WheelPosition;
  isWideGamut: boolean;
  name: string;
  gradientName: string;
  sourceApp?: string;
}

interface PickerViewProps {
  color: PickedColorState;
  stops: GradientStop[];
  angleDeg: number;
  activeStopIdx: number | null;
  onActiveStopChange: (idx: number | null) => void;
  onAngleChange: (deg: number) => void;
  /** Called with the new hex; `wheel` is given only when the change came from dragging the wheel. */
  onColorChange: (hex: string, wheel?: WheelPosition) => void;
  onStopsChange: (next: GradientStop[]) => void;
  onPickScreenColor: () => Promise<void>;
  onAddStopFromScreen: () => Promise<void>;
  /** What the save did: stored, skipped as a recent duplicate, or failed (and was reported). */
  /** Whether the current color is already saved; the bookmark is filled when it is. */
  isSaved: boolean;
  onSaveSwatch: () => Promise<SaveResult>;
  onSaveGradient: () => Promise<SaveResult>;
}

const ANGLES = [0, 45, 90, 135, 180];

function normalizeHexInput(raw: string): string {
  const trimmed = raw.trim().toUpperCase();
  if (/^[0-9A-F]{6}$/.test(trimmed)) return `#${trimmed}`;
  if (/^#[0-9A-F]{6}$/.test(trimmed)) return trimmed;
  return raw.toUpperCase();
}

export function PickerView({
  color,
  stops,
  angleDeg,
  activeStopIdx,
  onActiveStopChange,
  onAngleChange,
  onColorChange,
  onStopsChange,
  onPickScreenColor,
  onAddStopFromScreen,
  isSaved,
  onSaveSwatch,
  onSaveGradient,
}: PickerViewProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [draggingStopIdx, setDraggingStopIdx] = useState<number | null>(null);
  const [draggingWheel, setDraggingWheel] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);
  const gradientBarRef = useRef<HTMLDivElement | null>(null);
  const wheelRef = useRef<HTMLDivElement | null>(null);

  const oklchStr = color.oklchCss;
  const tailwindToken = `--color-brand: ${color.hex};`;

  const exportGradientCss = gradientCss(stops, angleDeg);
  const barPreviewGradient = gradientCss(stops, 90) ?? "none";

  const copyToken = async (key: string, value: string) => {
    if (!(await copyTextReliable(value))) {
      triggerSaved("Couldn't copy");
      return;
    }
    if (key === "gradient") return triggerSaved("Gradient copied!");
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1400);
  };

  const triggerSaved = (label: string) => {
    setSavedFeedback(label);
    setTimeout(() => setSavedFeedback(null), 1400);
  };

  // The wheel's color for a hue (degrees) and saturation (percent), from the pointer or the keyboard.
  const applyWheel = (h: number, s: number) => {
    const hex = hslToHex(h, s, 52);
    onColorChange(hex, { h, s });
    if (activeStopIdx !== null) {
      onStopsChange(stops.map((stop, i) => (i === activeStopIdx ? { ...stop, hex } : stop)));
    }
  };

  const updateWheelFromClient = (clientX: number, clientY: number) => {
    const el = wheelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const dx = clientX - rect.left - cx;
    const dy = clientY - rect.top - cy;
    const dist = Math.min(Math.hypot(dx, dy), cx);
    const angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    const sat = Math.round((dist / cx) * 100);
    applyWheel(angle, sat);
  };

  // Left and right turn the hue, up and down change the saturation; Shift moves ten at a time.
  const handleWheelKey = (e: React.KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const step = e.shiftKey ? 10 : 1;
    const hue = Math.round(color.wheel.h);
    const sat = Math.round(color.wheel.s);
    switch (e.key) {
      case "ArrowRight":
        applyWheel((hue + step) % 360, sat);
        break;
      case "ArrowLeft":
        applyWheel((hue - step + 360) % 360, sat);
        break;
      case "ArrowUp":
        applyWheel(hue, Math.min(100, sat + step));
        break;
      case "ArrowDown":
        applyWheel(hue, Math.max(0, sat - step));
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  // Arrow keys move a gradient stop along the bar, like dragging it; Shift moves ten at a time.
  const handleStopKey = (e: React.KeyboardEvent, idx: number) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const direction = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (direction === 0) return;
    e.preventDefault();
    if (activeStopIdx !== idx) onActiveStopChange(idx);
    const moved = stops[idx].position + direction * (e.shiftKey ? 10 : 1);
    const position = Math.max(0, Math.min(100, moved));
    onStopsChange(stops.map((s, i) => (i === idx ? { ...s, position } : s)));
  };

  useEffect(() => {
    if (draggingStopIdx === null && !draggingWheel) return;

    const handleMove = (e: PointerEvent) => {
      if (draggingStopIdx !== null && gradientBarRef.current) {
        const rect = gradientBarRef.current.getBoundingClientRect();
        const pct = Math.max(
          0,
          Math.min(100, Math.round(((e.clientX - rect.left) / rect.width) * 100))
        );
        onStopsChange(
          stops.map((s, i) =>
            i === draggingStopIdx ? { ...s, position: pct } : s
          )
        );
      } else if (draggingWheel) {
        updateWheelFromClient(e.clientX, e.clientY);
      }
    };

    const handleUp = () => {
      setDraggingStopIdx(null);
      setDraggingWheel(false);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [draggingStopIdx, draggingWheel, stops, activeStopIdx]);

  const selectStop = (idx: number) => {
    onActiveStopChange(idx);
    const target = stops[idx];
    if (target && /^#[0-9A-F]{6}$/i.test(normalizeHexInput(target.hex))) {
      onColorChange(normalizeHexInput(target.hex));
    }
  };

  const handleStopHexChange = (idx: number, raw: string) => {
    const normalized = normalizeHexInput(raw);
    onStopsChange(
      stops.map((s, i) => (i === idx ? { ...s, hex: normalized } : s))
    );
    if (/^#[0-9A-F]{6}$/.test(normalized)) {
      onColorChange(normalized);
    }
  };

  const cycleAngle = () => {
    const idx = ANGLES.indexOf(angleDeg);
    const next = ANGLES[(idx + 1) % ANGLES.length];
    onAngleChange(next);
  };

  // Thumb position on the 132px wheel
  const thumbAngleRad = (color.wheel.h * Math.PI) / 180;
  const thumbRadius = (color.wheel.s / 100) * 54;
  const thumbX = 66 + Math.cos(thumbAngleRad) * thumbRadius;
  const thumbY = 66 + Math.sin(thumbAngleRad) * thumbRadius;

  return (
    <div className="flex h-full flex-col justify-between gap-2.5">
      {/* Main Picker Card */}
      <div className="rounded-xl border border-slate-200/90 bg-slate-50/90 p-3 shadow-xs dark:border-white/10 dark:bg-white/[0.04]">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-medium text-slate-700 dark:border-white/12 dark:bg-white/10 dark:text-zinc-200">
              {color.isWideGamut ? "Display-P3 (wide)" : "sRGB"}
            </span>
            {color.sourceApp && (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                {color.sourceApp}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {!savedFeedback && activeStopIdx !== null && stops[activeStopIdx] ? (
              <button
                type="button"
                onClick={() => onActiveStopChange(null)}
                className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-medium text-indigo-600 dark:text-indigo-300"
              >
                Editing {stops[activeStopIdx].position}% • Done
              </button>
            ) : (
              <span aria-live="polite" aria-atomic="true" className="text-[11px] text-slate-500 dark:text-zinc-400">
                {savedFeedback ?? "Generated Names"}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3.5">
          {/* Interactive hue/saturation wheel */}
          <div
            ref={wheelRef}
            role="slider"
            aria-label="Color wheel (hue and saturation)"
            aria-valuemin={0}
            aria-valuemax={360}
            aria-valuenow={Math.round(color.wheel.h)}
            aria-valuetext={`Hue ${Math.round(color.wheel.h)} degrees, saturation ${Math.round(color.wheel.s)} percent, ${color.hex}`}
            tabIndex={0}
            onKeyDown={handleWheelKey}
            onPointerDown={(e) => {
              setDraggingWheel(true);
              updateWheelFromClient(e.clientX, e.clientY);
            }}
            className="relative h-[132px] w-[132px] shrink-0 cursor-crosshair touch-none rounded-full shadow-inner"
            style={{
              background:
                "radial-gradient(circle, #ffffff 0%, transparent 70%), conic-gradient(from 90deg, #ff2a54, #ff9f0a, #ffd60a, #30d158, #00c7be, #0a84ff, #bf5af2, #ff2a54)",
            }}
          >
            <div
              className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md"
              style={{ left: thumbX, top: thumbY, backgroundColor: color.hex }}
            />
          </div>

          {/* Color & Gradient Story */}
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-base font-semibold tracking-tight">
                {color.name}
              </p>
              <span
                className="h-5 w-5 shrink-0 rounded-md border border-black/10 shadow-sm dark:border-white/20"
                style={{ backgroundColor: color.hex }}
              />
            </div>
            <p className="text-xs leading-snug text-slate-600 dark:text-zinc-300">
              {color.gradientName}
            </p>
            <div className="mt-1 flex gap-1.5">
              <button
                type="button"
                onClick={onPickScreenColor}
                className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-indigo-500 px-2 py-1.5 text-[11px] font-medium text-white shadow-sm transition hover:bg-indigo-400 active:scale-[0.98]"
              >
                <Pipette className="h-3.5 w-3.5" />
                {activeStopIdx !== null ? "Pick Stop" : "Pick Loupe"}
              </button>
              <button
                type="button"
                onClick={onAddStopFromScreen}
                title="Add stop to gradient via NSColorSampler"
                className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100 dark:border-white/12 dark:bg-white/8 dark:text-zinc-200 dark:hover:bg-white/15"
              >
                <Plus className="h-3.5 w-3.5" />
                Stop
              </button>
              <button
                type="button"
                onClick={async () => {
                  const result = await onSaveSwatch();
                  if (result === "saved") triggerSaved("Swatch saved!");
                  else if (result === "duplicate") triggerSaved("Already saved");
                }}
                title={isSaved ? "Saved in Swatches" : "Save color to Swatches"}
                aria-label="Save swatch"
                aria-pressed={isSaved}
                className="flex items-center justify-center rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100 dark:border-white/12 dark:bg-white/8 dark:text-zinc-200 dark:hover:bg-white/15"
              >
                <Bookmark className={isSaved ? "h-3.5 w-3.5 fill-slate-900 dark:fill-white" : "h-3.5 w-3.5"} />
              </button>
            </div>
          </div>
        </div>

        {/* Gradient builder bar */}
        <div className="mt-3 border-t border-slate-200 pt-2.5 dark:border-white/10">
          <div className="mb-1.5 flex items-center justify-between text-[10.5px]">
            <span className="flex items-center gap-1 font-medium text-slate-700 dark:text-zinc-200">
              <Sparkles className="h-3 w-3 text-emerald-500" />
              Gradient Builder
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={cycleAngle}
                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[9.5px] text-slate-700 dark:border-white/12 dark:bg-white/8 dark:text-zinc-200"
                title="Cycle gradient angle"
              >
                {angleDeg}°
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!exportGradientCss) return triggerSaved("Use six hex digits per stop");
                  const result = await onSaveGradient();
                  if (result === "saved") triggerSaved("Gradient saved!");
                  else if (result === "duplicate") triggerSaved("Already saved");
                }}
                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[9.5px] font-medium text-slate-700 hover:bg-slate-100 dark:border-white/12 dark:bg-white/8 dark:text-zinc-200 dark:hover:bg-white/15"
              >
                Save Gradient
              </button>
            </div>
          </div>

          <div
            ref={gradientBarRef}
            className="relative h-8 w-full cursor-pointer touch-none rounded-lg border border-black/10 shadow-inner dark:border-white/15"
            style={{ background: barPreviewGradient }}
          >
            <button
              type="button"
              className="absolute inset-0 cursor-pointer rounded-lg"
              aria-label="Copy gradient CSS"
              title="Drag stops or click bar to copy CSS linear-gradient()"
              onClick={() => exportGradientCss
                ? copyToken("gradient", exportGradientCss)
                : triggerSaved("Use six hex digits per stop")}
            />
            {stops.map((stop, idx) => (
              <button
                key={`stop-${idx}`}
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  selectStop(idx);
                  setDraggingStopIdx(idx);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  selectStop(idx);
                }}
                onKeyDown={(e) => handleStopKey(e, idx)}
                aria-label={`Gradient stop ${stop.position}%`}
                className={`absolute top-1/2 h-6 w-3 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize rounded-sm border-2 transition-transform ${
                  activeStopIdx === idx || draggingStopIdx === idx
                    ? "scale-110 border-indigo-400 shadow-md ring-2 ring-white"
                    : "border-white/85"
                }`}
                style={{
                  left: `${stop.position}%`,
                  backgroundColor: normalizeHexInput(stop.hex),
                }}
              />
            ))}
          </div>

          <div className="mt-2 flex items-center justify-between gap-1 overflow-x-auto">
            {stops.map((stop, idx) => (
              <div
                key={`label-${idx}`}
                onClick={() => selectStop(idx)}
                className={`flex shrink-0 cursor-pointer items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] transition ${
                  activeStopIdx === idx
                    ? "border-indigo-400 bg-indigo-500/10 dark:bg-indigo-500/20"
                    : "border-slate-200 bg-white dark:border-white/10 dark:bg-white/8"
                }`}
              >
                <span className="font-mono text-slate-500 dark:text-zinc-400">
                  {stop.position}%
                </span>
                <input
                  type="text"
                  aria-label={`Stop ${idx + 1} hex`}
                  {...plainTextField}
                  value={stop.hex}
                  aria-invalid={!isHex6(stop.hex)}
                  onFocus={() => selectStop(idx)}
                  onChange={(e) => handleStopHexChange(idx, e.target.value)}
                  className="w-14 bg-transparent font-mono text-[10px] outline-none"
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom 1-Click Copy Pills */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { key: "oklch", title: "OKLCH", value: oklchStr },
          { key: "hex", title: "HEX", value: color.hex },
          { key: "tailwind", title: "Tailwind v4", value: tailwindToken },
        ].map((item) => {
          const isCopied = copiedKey === item.key;
          return (
            <motion.button
              key={item.key}
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => item.value && copyToken(item.key, item.value)}
              className="flex items-center justify-between gap-1 rounded-xl border border-slate-200/90 bg-slate-50/90 px-2.5 py-2 text-left transition hover:bg-slate-100 dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
            >
              <div className="min-w-0">
                <p className="text-[10.5px] font-semibold">{item.title}</p>
                <p className="truncate font-mono text-[9.5px] text-slate-500 dark:text-zinc-400">
                  {item.value || "…"}
                </p>
              </div>
              {isCopied ? (
                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-zinc-400" />
              )}
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}
