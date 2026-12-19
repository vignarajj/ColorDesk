import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import Database from "@tauri-apps/plugin-sql";
import { createTestDatabase, type TestDatabase } from "./test-support/sqlite.mjs";
import { resetInvokeHandlers } from "./test-support/fakeInvoke";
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
});

afterEach(() => {
  db.close();
});

describe("the main navigation is a set of tabs", () => {
  it("is a tablist with the five views, and the Picker selected", async () => {
    await renderApp();
    const names = screen.getAllByRole("tab").map((t) => t.textContent);
    expect(names).toEqual(["Picker", "Swatches", "Sandbox", "AI Extract", "Settings"]);
    expect(screen.getByRole("tab", { name: "Picker" })).toHaveAttribute("aria-selected", "true");
  });

  it("shows the chosen view in a tab panel named by its tab", async () => {
    await renderApp();
    fireEvent.click(screen.getByRole("tab", { name: "Settings" }));
    // The old panel is still animating out for a moment, so wait for the new one.
    await waitFor(() => expect(screen.getByRole("tabpanel")).toHaveAccessibleName("Settings"));
    expect(screen.getByRole("tab", { name: "Settings" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Picker" })).toHaveAttribute("aria-selected", "false");
  });

  it("switches views with the arrow keys", async () => {
    await renderApp();
    const picker = screen.getByRole("tab", { name: "Picker" });
    picker.focus();
    fireEvent.keyDown(picker, { key: "ArrowRight" });
    expect(await screen.findByLabelText("Search swatches")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Swatches" })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("tab", { name: "Swatches" }), { key: "End" });
    expect(await screen.findByText("Ollama AI Settings")).toBeInTheDocument();
  });

  it("lets the panel itself be reached by keyboard", async () => {
    await renderApp();
    expect(await screen.findByRole("tabpanel")).toHaveAttribute("tabindex", "0");
  });
});
