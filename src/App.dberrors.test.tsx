import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { createTestDatabase, type TestDatabase } from "./test-support/sqlite.mjs";
import Database from "@tauri-apps/plugin-sql";
import { resetInvokeHandlers, setInvokeHandler } from "./test-support/fakeInvoke";
import App from "./App";

const state = vi.hoisted(() => ({
  db: null as unknown,
  loadError: null as unknown,
}));

// Synchronous factory: an async one lets concurrent first imports resolve to the real module.
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (command: string, args?: Record<string, unknown>) =>
    import("./test-support/fakeInvoke").then((m) => m.fakeInvoke(command, args)),
}));

vi.mock("@tauri-apps/plugin-sql", () => ({
  default: {
    load: vi.fn(async () => {
      if (state.loadError) throw state.loadError;
      return state.db;
    }),
  },
}));

let db: TestDatabase;

const RESULT = {
  target: "https://acme.test",
  tokens: [{ role: "Primary", name: "Ink", hex: "#3366FF" }],
  rationale: "From the stylesheet.",
  sourceUsed: "css",
  status: "ai",
  warnings: [],
};

/** A database that works until a statement starting with one of `failing` is run. */
function failingOn(...failing: string[]) {
  state.db = {
    select: db.select,
    execute: (sql: string, params?: unknown[]) =>
      failing.some((prefix) => sql.trimStart().startsWith(prefix))
        ? Promise.reject(new Error("disk I/O error"))
        : db.execute(sql, params),
  };
}

/** Renders the app and waits for its mount-time settings load, so the first dynamic import has settled. */
async function renderApp() {
  render(<App />);
  await waitFor(() => expect(vi.mocked(Database.load)).toHaveBeenCalled());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
}

const goTo = (tab: string) => fireEvent.click(screen.getByRole("tab", { name: tab }));

beforeEach(() => {
  db = createTestDatabase();
  state.db = db;
  state.loadError = null;
  resetInvokeHandlers();
});

afterEach(() => {
  db.close();
});

describe("database failures are shown to the user", () => {
  it("does not claim a swatch was saved when the database is unavailable", async () => {
    state.loadError = new Error("database is locked");
    await renderApp();

    fireEvent.click(screen.getByRole("button", { name: "Save swatch" }));

    expect(await screen.findByText(/Couldn't save the swatch/)).toBeInTheDocument();
    expect(screen.getByText(/database is locked/)).toBeInTheDocument();
    expect(screen.queryByText("Swatch saved!")).not.toBeInTheDocument();
  });

  it("does not claim a gradient was saved when the insert fails", async () => {
    failingOn("INSERT");
    await renderApp();

    fireEvent.click(screen.getByRole("button", { name: "Save Gradient" }));

    expect(await screen.findByText(/Couldn't save the gradient/)).toBeInTheDocument();
    expect(screen.queryByText("Gradient saved!")).not.toBeInTheDocument();
  });

  it("shows an error, not demo swatches, when the swatch list cannot be loaded", async () => {
    state.loadError = new Error("database is locked");
    await renderApp();

    goTo("Swatches");

    expect(await screen.findByText(/Couldn't load swatches/)).toBeInTheDocument();
    expect(screen.queryByText("Vermilion Ember")).not.toBeInTheDocument();
    expect(screen.queryByText("Vivid Jade")).not.toBeInTheDocument();
    expect(screen.queryByText("Royal Indigo")).not.toBeInTheDocument();
  });

  it("reports a failed settings save instead of keeping it only in memory", async () => {
    failingOn("INSERT");
    await renderApp();

    goTo("Settings");
    fireEvent.change(await screen.findByLabelText("Ollama Host URL"), {
      target: { value: "http://127.0.0.1:11434" },
    });

    expect(await screen.findByText(/Couldn't save settings/)).toBeInTheDocument();
  });

  it("reports a failed delete and keeps the swatch listed", async () => {
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: "Save swatch" }));
    expect(await screen.findByText("Swatch saved!")).toBeInTheDocument();

    failingOn("DELETE");
    goTo("Swatches");
    const del = await screen.findByRole("button", { name: "Delete Persian Green" });
    fireEvent.click(del);

    expect(await screen.findByText(/Couldn't delete the swatch/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete Persian Green" })).toBeInTheDocument();
  });

  it("reports a failed import, keeps the pasted text, and says how many were saved", async () => {
    failingOn("INSERT");
    await renderApp();

    goTo("Swatches");
    fireEvent.click(await screen.findByRole("button", { name: "Import" }));
    const textarea = screen.getByPlaceholderText(/Paste CSS :root/i);
    fireEvent.change(textarea, { target: { value: ":root { --brand-cyan: #06B6D4; }" } });
    fireEvent.click(screen.getByRole("button", { name: "Parse & Import Tokens" }));

    expect(await screen.findByText(/Couldn't import all tokens \(0 of 1 saved\)/)).toBeInTheDocument();
    expect(textarea).toHaveValue(":root { --brand-cyan: #06B6D4; }");
  });

  it("does not show the saved state when a theme save fails", async () => {
    failingOn("INSERT");
    await renderApp();

    goTo("Sandbox");
    fireEvent.click(await screen.findByRole("button", { name: "Save theme" }));

    expect(await screen.findByText(/Couldn't save the theme/)).toBeInTheDocument();
  });

  it("does not show Saved when a brand template save fails", async () => {
    failingOn("INSERT");
    await renderApp();

    setInvokeHandler("extract_brand_palette", () => RESULT);
    goTo("AI Extract");
    fireEvent.change(await screen.findByLabelText("Website URL or brand name"), {
      target: { value: "https://acme.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Extract" }));
    await screen.findByText("Ink");
    fireEvent.click(screen.getByRole("button", { name: "Template" }));

    expect(await screen.findByText(/Couldn't save the template/)).toBeInTheDocument();
    expect(screen.queryByText("Saved")).not.toBeInTheDocument();
  });

  it("lets the user dismiss a database error", async () => {
    state.loadError = new Error("database is locked");
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: "Save swatch" }));
    expect(await screen.findByText(/Couldn't save the swatch/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Dismiss error" }));

    await waitFor(() =>
      expect(screen.queryByText(/Couldn't save the swatch/)).not.toBeInTheDocument()
    );
  });
});
