import type { GradientStop } from "../components/PickerView";
import { isHex6 } from "./hex";

export function orderedStops(stops: GradientStop[]) {
  return [...stops].sort((a, b) => a.position - b.position);
}

export function gradientCss(stops: GradientStop[], angle: number): string | null {
  if (stops.length < 2 || stops.some(s => !isHex6(s.hex))) return null;
  const values = orderedStops(stops).map(s => `${s.hex} ${s.position}%`);
  return `linear-gradient(${angle}deg, ${values.join(", ")})`;
}

// Read only the CSS shape emitted by ColorDesk, including older unsorted saves.
export function readGradient(css: string) {
  const match = /^linear-gradient\((\d{1,3})deg, (.+)\)$/.exec(css);
  if (!match || Number(match[1]) > 360) return null;
  const stops: GradientStop[] = [];
  for (const value of match[2].split(", ")) {
    const stop = /^(#[0-9a-f]{6}) (\d{1,3})%$/i.exec(value);
    if (!stop || Number(stop[2]) > 100) return null;
    stops.push({ hex: stop[1], position: Number(stop[2]) });
  }
  return stops.length >= 2 ? { angle: Number(match[1]), stops: orderedStops(stops) } : null;
}
