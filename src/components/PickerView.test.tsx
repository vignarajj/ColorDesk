import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { GradientStop, PickedColorState, PickerView } from "./PickerView";
import { hslToHex } from "../lib/wheel";

// jsdom has no PointerEvent, so testing-library would send a plain Event and lose clientX and
// clientY. A MouseEvent carries them.
if (!("PointerEvent" in window)) {
  Object.defineProperty(window, "PointerEvent", { configurable: true, value: class extends MouseEvent {} });
}

const baseColor: PickedColorState = {
  hex: "#00A389",
  oklchCss: "oklch(64% 0.12 180)",
  displayP3Css: "color(display-p3 0 0.63 0.54)",
  wheel: { h: 0, s: 100 },
  isWideGamut: false,
  name: "Persian Green",
  gradientName: "Calm",
};

const threeStops: GradientStop[] = [
  { hex: "#111111", position: 0 },
  { hex: "#888888", position: 50 },
  { hex: "#EEEEEE", position: 100 },
];

const spies = {
  onColorChange: vi.fn(),
  onStopsChange: vi.fn(),
  onActiveStopChange: vi.fn(),
  onAngleChange: vi.fn(),
};

/** PickerView is controlled, so keep the state the way App does. */
function Harness({ initialActive = null, isSaved = false }: { initialActive?: number | null; isSaved?: boolean }) {
  const [color, setColor] = useState(baseColor);
  const [stops, setStops] = useState(threeStops);
  const [active, setActive] = useState<number | null>(initialActive);
  const [angle, setAngle] = useState(135);
  return (
    <PickerView
      color={color}
      stops={stops}
      angleDeg={angle}
      activeStopIdx={active}
      onActiveStopChange={(idx) => {
        spies.onActiveStopChange(idx);
        setActive(idx);
      }}
      onAngleChange={(deg) => {
        spies.onAngleChange(deg);
        setAngle(deg);
      }}
      onColorChange={(hex, wheel) => {
        if (wheel) spies.onColorChange(hex, wheel);
        else spies.onColorChange(hex);
        setColor((c) => ({ ...c, hex, wheel: wheel ?? c.wheel }));
      }}
      onStopsChange={(next) => {
        spies.onStopsChange(next);
        setStops(next);
      }}
      onPickScreenColor={async () => {}}
      onAddStopFromScreen={async () => {}}
      isSaved={isSaved}
      onSaveSwatch={async () => "saved"}
      onSaveGradient={async () => "saved"}
    />
  );
}

/** jsdom does no layout, so give an element a box. */
function giveBox(el: HTMLElement, box: { left: number; top: number; width: number; height: number }) {
  el.getBoundingClientRect = () =>
    ({ ...box, right: box.left + box.width, bottom: box.top + box.height, x: box.left, y: box.top, toJSON: () => ({}) }) as DOMRect;
}

const wheel = () => screen.getByRole("slider", { name: /Color wheel/ });
const bar = () => screen.getByRole("button", { name: "Copy gradient CSS" }).parentElement!;
const lastCall = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls[fn.mock.calls.length - 1];

beforeEach(() => {
  Object.values(spies).forEach((s) => s.mockClear());
});

describe("color wheel", () => {
  // A 132 px wheel at (100, 50): centre (166, 116), radius 66.
  const setup = (active: number | null = null) => {
    render(<Harness initialActive={active} />);
    giveBox(wheel(), { left: 100, top: 50, width: 132, height: 132 });
  };

  it("picks the hue by angle and the saturation by distance from the centre", () => {
    setup();
    fireEvent.pointerDown(wheel(), { clientX: 232, clientY: 116 }); // the right rim: hue 0, full saturation
    expect(lastCall(spies.onColorChange)).toEqual([hslToHex(0, 100, 52), { h: 0, s: 100 }]);

    fireEvent.pointerDown(wheel(), { clientX: 166, clientY: 182 }); // the bottom rim: hue 90
    expect(lastCall(spies.onColorChange)).toEqual([hslToHex(90, 100, 52), { h: 90, s: 100 }]);

    fireEvent.pointerDown(wheel(), { clientX: 166, clientY: 83 }); // halfway up from the centre: hue 270, half saturation
    expect(lastCall(spies.onColorChange)).toEqual([hslToHex(270, 50, 52), { h: 270, s: 50 }]);
  });

  it("gives a gray at the centre", () => {
    setup();
    fireEvent.pointerDown(wheel(), { clientX: 166, clientY: 116 });
    const [hex, position] = lastCall(spies.onColorChange);
    expect(position.s).toBe(0);
    expect(hex).toBe(hslToHex(position.h, 0, 52));
    expect(hex.slice(1, 3)).toBe(hex.slice(3, 5)); // equal channels: a gray
  });

  it("follows the pointer while dragging and never exceeds full saturation", () => {
    setup();
    fireEvent.pointerDown(wheel(), { clientX: 166, clientY: 116 });
    fireEvent.pointerMove(window, { clientX: 232, clientY: 116 });
    expect(lastCall(spies.onColorChange)[1]).toEqual({ h: 0, s: 100 });
    fireEvent.pointerMove(window, { clientX: 600, clientY: 116 }); // far outside the wheel
    expect(lastCall(spies.onColorChange)[1]).toEqual({ h: 0, s: 100 });
  });

  it("stops following the pointer once it is released", () => {
    setup();
    fireEvent.pointerDown(wheel(), { clientX: 166, clientY: 116 });
    fireEvent.pointerUp(window);
    const before = spies.onColorChange.mock.calls.length;
    fireEvent.pointerMove(window, { clientX: 232, clientY: 116 });
    expect(spies.onColorChange.mock.calls.length).toBe(before);
  });

  it("colors the active gradient stop, and only that one", () => {
    setup(1);
    fireEvent.pointerDown(wheel(), { clientX: 232, clientY: 116 });
    const next = lastCall(spies.onStopsChange)[0] as GradientStop[];
    expect(next[1].hex).toBe(hslToHex(0, 100, 52));
    expect(next[0]).toEqual(threeStops[0]);
    expect(next[2]).toEqual(threeStops[2]);
  });

  it("leaves the gradient alone when no stop is active", () => {
    setup(null);
    fireEvent.pointerDown(wheel(), { clientX: 232, clientY: 116 });
    expect(spies.onStopsChange).not.toHaveBeenCalled();
  });

  it("draws the thumb where the color is", () => {
    setup();
    const thumb = wheel().firstElementChild as HTMLElement;
    // {h: 0, s: 100} is the right edge of the 54 px thumb track around the centre (66, 66).
    expect(thumb.style.left).toBe("120px");
    expect(thumb.style.top).toBe("66px");
  });
});

describe("gradient stops", () => {
  // A bar 200 px wide starting at x = 10.
  const setup = () => {
    render(<Harness />);
    giveBox(bar(), { left: 10, top: 0, width: 200, height: 32 });
  };
  const stopButton = (percent: number) => screen.getByRole("button", { name: `Gradient stop ${percent}%` });

  it("moves a stop to where the pointer is, as a percentage of the bar", () => {
    setup();
    fireEvent.pointerDown(stopButton(50));
    fireEvent.pointerMove(window, { clientX: 110 }); // (110 - 10) / 200 = 50 %
    fireEvent.pointerMove(window, { clientX: 60 }); // 25 %
    const next = lastCall(spies.onStopsChange)[0] as GradientStop[];
    expect(next.map((s) => s.position)).toEqual([0, 25, 100]);
    expect(next[1].hex).toBe("#888888");
  });

  it("keeps a stop on the bar when the pointer leaves it", () => {
    setup();
    fireEvent.pointerDown(stopButton(50));
    fireEvent.pointerMove(window, { clientX: -500 });
    expect((lastCall(spies.onStopsChange)[0] as GradientStop[])[1].position).toBe(0);
    fireEvent.pointerMove(window, { clientX: 5000 });
    expect((lastCall(spies.onStopsChange)[0] as GradientStop[])[1].position).toBe(100);
  });

  it("selects the stop it grabs and shows its color", () => {
    setup();
    fireEvent.pointerDown(stopButton(100));
    expect(spies.onActiveStopChange).toHaveBeenCalledWith(2);
    expect(spies.onColorChange).toHaveBeenCalledWith("#EEEEEE");
  });

  it("stops dragging when the pointer is released", () => {
    setup();
    fireEvent.pointerDown(stopButton(50));
    fireEvent.pointerUp(window);
    spies.onStopsChange.mockClear();
    fireEvent.pointerMove(window, { clientX: 60 });
    expect(spies.onStopsChange).not.toHaveBeenCalled();
  });
});

describe("editing a stop's hex", () => {
  const input = (n: number) => screen.getByLabelText(`Stop ${n} hex`) as HTMLInputElement;

  it("accepts a color typed without the # or in lowercase, and uses it", () => {
    render(<Harness />);
    fireEvent.change(input(1), { target: { value: "ff8800" } });
    expect(input(1).value).toBe("#FF8800");
    expect(spies.onColorChange).toHaveBeenCalledWith("#FF8800");
    expect((lastCall(spies.onStopsChange)[0] as GradientStop[])[0].hex).toBe("#FF8800");
  });

  it("keeps what is typed while it is incomplete, without changing the color", () => {
    render(<Harness />);
    for (const partial of ["f", "ff8", "#ff88", "#ff880", "#ff88zz", "#ff88001"]) {
      fireEvent.change(input(2), { target: { value: partial } });
      expect(input(2).value, partial).toBe(partial.toUpperCase());
    }
    expect(spies.onColorChange).not.toHaveBeenCalled();
  });

  it("changes only the stop being edited", () => {
    render(<Harness />);
    fireEvent.change(input(3), { target: { value: "#123456" } });
    const next = lastCall(spies.onStopsChange)[0] as GradientStop[];
    expect(next.map((s) => s.hex)).toEqual(["#111111", "#888888", "#123456"]);
  });

  it("selects the stop when its field is focused", () => {
    render(<Harness />);
    fireEvent.focus(input(2));
    expect(spies.onActiveStopChange).toHaveBeenCalledWith(1);
    expect(spies.onColorChange).toHaveBeenCalledWith("#888888");
  });
});

describe("gradient angle", () => {
  it("cycles through the five directions and wraps around", () => {
    render(<Harness />);
    const button = screen.getByTitle("Cycle gradient angle");
    expect(button).toHaveTextContent("135°");
    fireEvent.click(button);
    expect(button).toHaveTextContent("180°");
    fireEvent.click(button);
    expect(button).toHaveTextContent("0°");
    for (let i = 0; i < 4; i++) fireEvent.click(button);
    expect(button).toHaveTextContent("180°");
  });
});

describe("color wheel keyboard control", () => {
  const key = (name: string, init: Record<string, unknown> = {}) => fireEvent.keyDown(wheel(), { key: name, ...init });
  const colorAfter = () => lastCall(spies.onColorChange) as [string, { h: number; s: number }];

  it("reports its position as a slider: hue as the value, and the whole color as text", () => {
    render(<Harness />);
    expect(wheel()).toHaveAttribute("aria-valuemin", "0");
    expect(wheel()).toHaveAttribute("aria-valuemax", "360");
    expect(wheel()).toHaveAttribute("aria-valuenow", "0");
    expect(wheel()).toHaveAttribute("aria-valuetext", "Hue 0 degrees, saturation 100 percent, #00A389");
  });

  it("changes the hue with left and right, wrapping around the circle", () => {
    render(<Harness />);
    key("ArrowRight");
    expect(colorAfter()[1]).toEqual({ h: 1, s: 100 });
    key("ArrowLeft");
    key("ArrowLeft");
    expect(colorAfter()[1]).toEqual({ h: 359, s: 100 });
  });

  it("changes the saturation with up and down, never leaving 0 to 100", () => {
    render(<Harness />);
    key("ArrowDown");
    expect(colorAfter()[1]).toEqual({ h: 0, s: 99 });
    key("ArrowUp");
    key("ArrowUp"); // already at 100
    expect(colorAfter()[1]).toEqual({ h: 0, s: 100 });
    for (let i = 0; i < 12; i++) key("ArrowDown", { shiftKey: true });
    expect(colorAfter()[1].s).toBe(0);
  });

  it("moves ten at a time with Shift", () => {
    render(<Harness />);
    key("ArrowRight", { shiftKey: true });
    expect(colorAfter()[1].h).toBe(10);
    key("ArrowDown", { shiftKey: true });
    expect(colorAfter()[1].s).toBe(90);
  });

  it("makes the color the same one a pointer would make at that spot", () => {
    render(<Harness />);
    key("ArrowRight", { shiftKey: true });
    expect(colorAfter()[0]).toBe(hslToHex(10, 100, 52));
  });

  it("colors the active gradient stop, like the pointer does", () => {
    render(<Harness initialActive={1} />);
    key("ArrowRight");
    const next = lastCall(spies.onStopsChange)[0] as GradientStop[];
    expect(next[1].hex).toBe(hslToHex(1, 100, 52));
    expect(next[0]).toEqual(threeStops[0]);
  });

  it("ignores other keys and leaves the page alone on the keys it handles", () => {
    render(<Harness />);
    key("a");
    key("Enter", { metaKey: true });
    expect(spies.onColorChange).not.toHaveBeenCalled();
    expect(fireEvent.keyDown(wheel(), { key: "ArrowUp" })).toBe(false);
  });
});

describe("gradient stop keyboard control", () => {
  const stopButton = (percent: number) => screen.getByRole("button", { name: `Gradient stop ${percent}%` });
  const positions = () => (lastCall(spies.onStopsChange)[0] as GradientStop[]).map((s) => s.position);

  it("moves a stop one percent with the arrow keys, and ten with Shift", () => {
    render(<Harness />);
    fireEvent.keyDown(stopButton(50), { key: "ArrowRight" });
    expect(positions()).toEqual([0, 51, 100]);
    fireEvent.keyDown(stopButton(51), { key: "ArrowLeft", shiftKey: true });
    expect(positions()).toEqual([0, 41, 100]);
  });

  it("keeps a stop between 0 and 100", () => {
    render(<Harness />);
    fireEvent.keyDown(stopButton(100), { key: "ArrowRight", shiftKey: true });
    expect(positions()).toEqual([0, 50, 100]);
    fireEvent.keyDown(stopButton(0), { key: "ArrowLeft" });
    expect(positions()).toEqual([0, 50, 100]);
  });

  it("selects the stop it moves, and ignores other keys", () => {
    render(<Harness />);
    fireEvent.keyDown(stopButton(50), { key: "ArrowRight" });
    expect(spies.onActiveStopChange).toHaveBeenCalledWith(1);
    spies.onStopsChange.mockClear();
    fireEvent.keyDown(stopButton(51), { key: "x" });
    expect(spies.onStopsChange).not.toHaveBeenCalled();
  });
});

describe("the save bookmark", () => {
  const bookmark = () => screen.getByRole("button", { name: "Save swatch" });

  it("is an empty outline while the color is not saved", () => {
    render(<Harness />);
    expect(bookmark()).toHaveAttribute("aria-pressed", "false");
    expect(bookmark()).toHaveAttribute("title", "Save color to Swatches");
    expect(bookmark().querySelector("svg")).not.toHaveClass("fill-slate-900");
    expect(bookmark().querySelector("svg")).not.toHaveClass("dark:fill-white");
  });

  it("is filled, dark in the light theme and white in the dark theme, once the color is saved", () => {
    render(<Harness isSaved />);
    expect(bookmark()).toHaveAttribute("aria-pressed", "true");
    expect(bookmark()).toHaveAttribute("title", "Saved in Swatches");
    expect(bookmark().querySelector("svg")).toHaveClass("fill-slate-900", "dark:fill-white");
  });
});
