import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import Database from "@tauri-apps/plugin-sql";
import { createTestDatabase, type TestDatabase } from "./test-support/sqlite.mjs";
import { resetInvokeHandlers, setInvokeHandler } from "./test-support/fakeInvoke";
import App from "./App";

const state = vi.hoisted(() => ({ db: null as unknown }));

// Synchronous factory: an async one lets concurrent first imports resolve to the real module.
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (command: string, args?: Record<string, unknown>) =>
    import("./test-support/fakeInvoke").then((m) => m.fakeInvoke(command, args)),
}));
vi.mock("@tauri-apps/plugin-sql", () => ({
  default: { load: vi.fn(async () => state.db) },
}));

let db: TestDatabase;
let stories: Array<{ startHex: string; endHex: string; angleDeg: number }>;

const picked = {
  hex: "#FF0000",
  oklch: [63, 0.26, 29],
  oklchCss: "oklch(63% 0.26 29)",
  displayP3Css: "color(display-p3 0.9175 0.2003 0.1386)",
  isWideGamut: false,
  sourceApp: "Figma",
  bundleId: "com.figma.Desktop",
};

// StrictMode runs every state updater twice to expose side effects inside them. A rendered app must
// still do each thing once per user action.
async function renderStrictApp() {
  render(
    <StrictMode>
      <App />
    </StrictMode>
  );
  await waitFor(() => expect(vi.mocked(Database.load)).toHaveBeenCalled());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  stories.length = 0; // only count what the interaction itself causes
}

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 60));
  });

beforeEach(() => {
  db = createTestDatabase();
  state.db = db;
  resetInvokeHandlers();
  stories = [];
  setInvokeHandler("pick_screen_color", () => picked);
  setInvokeHandler("describe_gradient", (args) => {
    stories.push(args as { startHex: string; endHex: string; angleDeg: number });
    return `Story ${stories.length}`;
  });
});

afterEach(() => {
  db.close();
});

describe("effects run once per action, even where React runs updaters twice", () => {
  it("adding a stop from the screen asks for the gradient story once", async () => {
    await renderStrictApp();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    await settle();
    expect(stories).toHaveLength(1);
    expect(stories[0].endHex).toBe("#FF0000");
  });

  it("picking into the active stop asks for the gradient story once", async () => {
    await renderStrictApp();
    fireEvent.focus(screen.getByLabelText("Stop 2 hex")); // makes stop 2 active
    stories.length = 0;
    fireEvent.click(await screen.findByRole("button", { name: /Pick Stop/ }));
    await settle();
    expect(stories).toHaveLength(1);
  });

  it("changing the angle asks for the gradient story once", async () => {
    await renderStrictApp();
    fireEvent.click(screen.getByTitle("Cycle gradient angle"));
    await settle();
    expect(stories).toHaveLength(1);
    expect(stories[0].angleDeg).toBe(180);
  });
});
