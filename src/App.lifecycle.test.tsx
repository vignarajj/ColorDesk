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
  resetInvokeHandlers();
});

afterEach(() => {
  vi.restoreAllMocks();
  db.close();
});

/** jsdom has no canvas; give the PNG card something to draw on. */
function stubCanvas() {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillStyle: "",
    font: "",
    fillRect: vi.fn(),
    fillText: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,iVBORw0KGgo=");
}

describe("PNG card", () => {
  it("says where the file was saved, using the path the backend returned", async () => {
    stubCanvas();
    const calls: Array<Record<string, unknown>> = [];
    setInvokeHandler("save_png_to_downloads", (args) => {
      calls.push(args);
      return "/Users/someone/Downloads/colordesk-palette-1.png";
    });
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: "Save swatch" }));
    await screen.findByText("Swatch saved!");
    goTo("Swatches");
    await screen.findByText("Swatches History (1)");

    fireEvent.click(await screen.findByRole("button", { name: /PNG Card/ }));

    expect(await screen.findByText("Saved colordesk-palette-1.png")).toBeInTheDocument();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ dataUrl: "data:image/png;base64,iVBORw0KGgo=" });
  });

  it("shows the error and does not claim success when the backend cannot save", async () => {
    stubCanvas();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    setInvokeHandler("save_png_to_downloads", () => {
      throw "Failed to write PNG: Permission denied (os error 13)";
    });
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: "Save swatch" }));
    await screen.findByText("Swatch saved!");
    goTo("Swatches");
    await screen.findByText("Swatches History (1)");

    fireEvent.click(await screen.findByRole("button", { name: /PNG Card/ }));

    expect(await screen.findByText(/Couldn't save the PNG: Failed to write PNG: Permission denied/)).toBeInTheDocument();
    expect(screen.queryByText(/Saved/)).not.toBeInTheDocument();
    expect(click).not.toHaveBeenCalled(); // no pretend "download" through the webview
  });

  it("shows an error when the card cannot be drawn", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const saved = vi.fn();
    setInvokeHandler("save_png_to_downloads", saved);
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: "Save swatch" }));
    await screen.findByText("Swatch saved!");
    goTo("Swatches");
    await screen.findByText("Swatches History (1)");

    fireEvent.click(await screen.findByRole("button", { name: /PNG Card/ }));

    expect(await screen.findByText(/Couldn't draw the PNG card/)).toBeInTheDocument();
    expect(saved).not.toHaveBeenCalled();
  });
});

describe("startup problems reported by the app", () => {
  it("shows a lost global shortcut in the alert banner, and it can be dismissed", async () => {
    setInvokeHandler("get_startup_issues", () => [
      "The global shortcut Cmd+Shift+C is unavailable (already registered); another app may be using it. The menu bar icon still opens ColorDesk Manager.",
    ]);
    await renderApp();

    expect(await screen.findByRole("alert")).toHaveTextContent(/Cmd\+Shift\+C is unavailable/);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss error" }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("shows nothing when there are no startup problems", async () => {
    setInvokeHandler("get_startup_issues", () => []);
    await renderApp();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows nothing, and keeps working, when the command is not available", async () => {
    await renderApp(); // the default test double rejects unknown commands
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save swatch" })).toBeInTheDocument();
  });
});
