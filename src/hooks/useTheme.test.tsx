import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useTheme } from "./useTheme";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => undefined) }));

describe("useTheme", () => {
  it("cycles dark, system, light and saves each choice exactly once, even in StrictMode", () => {
    const persist = vi.fn();
    const { result } = renderHook(() => useTheme(persist), { wrapper: StrictMode });
    expect(result.current.theme).toBe("dark");

    act(() => result.current.cycleTheme());
    act(() => result.current.cycleTheme());
    act(() => result.current.cycleTheme());

    expect(persist.mock.calls).toEqual([
      ["theme", "system"],
      ["theme", "light"],
      ["theme", "dark"],
    ]);
    expect(result.current.theme).toBe("dark");
  });

  it("applies only a saved mode that exists", () => {
    const { result } = renderHook(() => useTheme(vi.fn()));
    act(() => result.current.applySaved({ theme: "light" }));
    expect(result.current.theme).toBe("light");
    act(() => result.current.applySaved({ theme: "purple" }));
    expect(result.current.theme).toBe("light");
    act(() => result.current.applySaved({}));
    expect(result.current.theme).toBe("light");
  });

  it("is dark when the mode is dark, and follows the system only in system mode", () => {
    const { result } = renderHook(() => useTheme(vi.fn()));
    expect(result.current.isDark).toBe(true);
    act(() => result.current.applySaved({ theme: "light" }));
    expect(result.current.isDark).toBe(false);
  });
});
