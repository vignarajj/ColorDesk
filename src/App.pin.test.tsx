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
let pinCalls: boolean[];

async function renderApp() {
  render(<App />);
  await waitFor(() => expect(vi.mocked(Database.load)).toHaveBeenCalled());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
}

const pinButton = () => screen.getByRole("button", { name: "Keep in front" });
const header = () => screen.getByRole("banner");

beforeEach(() => {
  db = createTestDatabase();
  state.db = db;
  resetInvokeHandlers();
  pinCalls = [];
  setInvokeHandler("set_popover_pinned", (args) => {
    pinCalls.push(args.pinned as boolean);
  });
});

afterEach(() => {
  db.close();
});

describe("keeping the window in front", () => {
  it("has a button right after the Ollama status, not pressed at first", async () => {
    await renderApp();
    expect(pinButton()).toHaveAttribute("aria-pressed", "false");
    const ollama = screen.getByTitle(/Ollama (connected|offline)/);
    expect(ollama.nextElementSibling).toBe(pinButton());
  });

  it("pins the window when pressed and releases it when pressed again", async () => {
    await renderApp();
    fireEvent.click(pinButton());
    await waitFor(() => expect(pinButton()).toHaveAttribute("aria-pressed", "true"));
    expect(pinCalls).toEqual([true]);

    fireEvent.click(pinButton());
    await waitFor(() => expect(pinButton()).toHaveAttribute("aria-pressed", "false"));
    expect(pinCalls).toEqual([true, false]);
  });

  it("lets the header be dragged only while the window is pinned", async () => {
    await renderApp();
    expect(header()).not.toHaveAttribute("data-tauri-drag-region");
    fireEvent.click(pinButton());
    await waitFor(() => expect(header()).toHaveAttribute("data-tauri-drag-region"));
    fireEvent.click(pinButton());
    await waitFor(() => expect(header()).not.toHaveAttribute("data-tauri-drag-region"));
  });

  it("says so and stays unpinned when the window cannot be pinned", async () => {
    setInvokeHandler("set_popover_pinned", () => {
      throw new Error("window is gone");
    });
    await renderApp();
    fireEvent.click(pinButton());
    expect(await screen.findByText(/Couldn't pin the window: window is gone/)).toBeInTheDocument();
    expect(pinButton()).toHaveAttribute("aria-pressed", "false");
    expect(header()).not.toHaveAttribute("data-tauri-drag-region");
  });
});
