import { beforeEach, describe, expect, it, vi } from "vitest";
import { logFromUi } from "./log";

const state = vi.hoisted(() => ({
  calls: [] as Array<{ command: string; args: Record<string, unknown> }>,
  fail: false,
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (command: string, args: Record<string, unknown>) => {
    state.calls.push({ command, args });
    if (state.fail) throw new Error("not available");
  }),
}));

beforeEach(() => {
  state.calls = [];
  state.fail = false;
});

describe("logFromUi", () => {
  it("sends the level, the scope and the message to the backend log", async () => {
    await logFromUi("error", "pick-color", new Error("sampler failed"));
    expect(state.calls).toEqual([
      { command: "log_from_ui", args: { level: "error", scope: "pick-color", message: "sampler failed" } },
    ]);
  });

  it("takes the text of a string or of anything else that was thrown", async () => {
    await logFromUi("warn", "a", "plain string");
    await logFromUi("warn", "b", 42);
    expect(state.calls.map((c) => c.args.message)).toEqual(["plain string", "42"]);
  });

  it("never throws, even where there is no backend to log to", async () => {
    state.fail = true;
    await expect(logFromUi("error", "x", new Error("y"))).resolves.toBeUndefined();
  });
});
