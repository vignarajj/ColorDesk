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
// One view that always crashes when it renders.
vi.mock("./components/SettingsView", () => ({
  SettingsView: () => {
    throw new Error("settings view crashed");
  },
}));

let db: TestDatabase;
let logged: Array<Record<string, unknown>>;

async function renderApp() {
  render(<App />);
  await waitFor(() => expect(vi.mocked(Database.load)).toHaveBeenCalled());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
}

beforeEach(() => {
  db = createTestDatabase();
  state.db = db;
  resetInvokeHandlers();
  logged = [];
  setInvokeHandler("log_from_ui", (args) => void logged.push(args));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  db.close();
});

describe("a view that crashes does not take the window with it", () => {
  it("shows a message in the view, keeps the header and tabs, and logs it", async () => {
    await renderApp();
    fireEvent.click(screen.getByRole("tab", { name: "Settings" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong");
    // The rest of the window still works.
    expect(screen.getByRole("tab", { name: "Picker" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close popover" })).toBeInTheDocument();
    await waitFor(() => expect(logged.some((l) => l.scope === "render-view" && l.level === "error")).toBe(true));
  });

  it("recovers by switching to another view", async () => {
    await renderApp();
    fireEvent.click(screen.getByRole("tab", { name: "Settings" }));
    await screen.findByRole("alert");

    fireEvent.click(screen.getByRole("tab", { name: "Picker" }));
    expect(await screen.findByRole("button", { name: "Save swatch" })).toBeInTheDocument();
    expect(screen.queryByText("Something went wrong")).not.toBeInTheDocument();
  });
});
