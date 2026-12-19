import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copyTextReliable } from "./clipboard";

const state = vi.hoisted(() => ({
  copy: (() => undefined) as (text: string) => unknown,
  logged: [] as Array<Record<string, unknown>>,
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (command: string, args: Record<string, unknown>) => {
    if (command === "log_from_ui") {
      state.logged.push(args);
      return;
    }
    if (command === "copy_to_clipboard") return state.copy(String(args.text));
    throw new Error(`unexpected ${command}`);
  }),
}));

const setWebClipboard = (value: unknown) =>
  Object.defineProperty(navigator, "clipboard", { configurable: true, value });

beforeEach(() => {
  state.copy = () => undefined;
  state.logged = [];
  setWebClipboard(undefined);
});

afterEach(() => setWebClipboard(undefined));

describe("copyTextReliable", () => {
  it("copies through the app and says it worked", async () => {
    const copied: string[] = [];
    state.copy = (text) => void copied.push(text);
    expect(await copyTextReliable("#00A389")).toBe(true);
    expect(copied).toEqual(["#00A389"]);
    expect(state.logged).toEqual([]);
  });

  it("falls back to the web clipboard when the app cannot copy", async () => {
    state.copy = () => {
      throw new Error("pbcopy missing");
    };
    const writeText = vi.fn(async () => undefined);
    setWebClipboard({ writeText });
    expect(await copyTextReliable("hello")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("hello");
  });

  it("says it failed, and logs why, when nothing can copy", async () => {
    state.copy = () => {
      throw new Error("pbcopy missing");
    };
    expect(await copyTextReliable("hello")).toBe(false);
    expect(state.logged).toEqual([
      { level: "warn", scope: "copy", message: "The clipboard is not available" },
    ]);
  });

  it("says it failed when the web clipboard refuses", async () => {
    state.copy = () => {
      throw new Error("x");
    };
    setWebClipboard({ writeText: vi.fn(async () => Promise.reject(new Error("denied"))) });
    expect(await copyTextReliable("hello")).toBe(false);
    expect(state.logged[0]).toMatchObject({ level: "warn", scope: "copy", message: "denied" });
  });
});
