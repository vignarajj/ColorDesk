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
let logged: Array<{ level: string; scope: string; message: string }>;

async function renderApp() {
  render(<App />);
  await waitFor(() => expect(vi.mocked(Database.load)).toHaveBeenCalled());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
}

const goTo = (tab: string) => fireEvent.click(screen.getByRole("tab", { name: tab }));
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

beforeEach(() => {
  db = createTestDatabase();
  state.db = db;
  resetInvokeHandlers();
  logged = [];
  setInvokeHandler("log_from_ui", (args) => {
    logged.push(args as { level: string; scope: string; message: string });
  });
});

afterEach(() => {
  db.close();
});

describe("a failed color pick is shown and logged", () => {
  it("shows why in the alert banner and writes one error line", async () => {
    setInvokeHandler("pick_screen_color", () => {
      throw "Color sampler must run on the main thread";
    });
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: /Pick Loupe/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't pick a color: Color sampler must run on the main thread"
    );
    await settle();
    expect(logged).toEqual([
      { level: "error", scope: "pick-color", message: "Color sampler must run on the main thread" },
    ]);
  });

  it("clears the timeout banner after a successful retry", async () => {
    setInvokeHandler("pick_screen_color", () => { throw new Error("Color picker timed out"); });
    await renderApp();
    const pick = screen.getByRole("button", { name: /Pick Loupe/ });
    fireEvent.click(pick);
    expect(await screen.findByRole("alert")).toHaveTextContent("Color picker timed out");

    setInvokeHandler("pick_screen_color", () => ({
      hex: "#03B401",
      oklchCss: "oklch(67% 0.23 142)",
      displayP3Css: "color(display-p3 0.32 0.7 0.2)",
      isWideGamut: false,
    }));
    fireEvent.click(pick);
    await screen.findByRole("button", { name: /HEX #03B401/ });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("clears a previous timeout when a retry is cancelled", async () => {
    setInvokeHandler("pick_screen_color", () => { throw new Error("Color picker timed out"); });
    await renderApp();
    const pick = screen.getByRole("button", { name: /Pick Loupe/ });
    fireEvent.click(pick);
    await screen.findByRole("alert");
    setInvokeHandler("pick_screen_color", () => null);
    fireEvent.click(pick);
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("keeps unrelated startup warnings when a pick is cancelled", async () => {
    setInvokeHandler("get_startup_issues", () => ["Shortcut unavailable"]);
    setInvokeHandler("pick_screen_color", () => null);
    await renderApp();
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: /Pick Loupe/ }));
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("Shortcut unavailable");
  });

  it("shows and logs nothing when the person cancels the loupe", async () => {
    setInvokeHandler("pick_screen_color", () => null);
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: /Pick Loupe/ }));
    await settle();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(logged).toEqual([]);
  });
});

describe("a failed copy is shown, not reported as copied", () => {
  const failCopy = () =>
    setInvokeHandler("copy_to_clipboard", () => {
      throw new Error("pbcopy missing");
    });

  it("on the Picker's copy pills", async () => {
    failCopy();
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: /^HEX/ }));
    expect(await screen.findByText("Couldn't copy")).toBeInTheDocument();
    await settle();
    expect(logged.map((l) => l.scope)).toEqual(["copy"]);
  });

  it("says nothing special when the copy works", async () => {
    const copied: string[] = [];
    setInvokeHandler("copy_to_clipboard", (args) => void copied.push(String(args.text)));
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: /^HEX/ }));
    await settle();
    expect(copied).toEqual(["#00A389"]);
    expect(screen.queryByText("Couldn't copy")).not.toBeInTheDocument();
    expect(logged).toEqual([]);
  });

  it("in the Sandbox", async () => {
    failCopy();
    await renderApp();
    goTo("Sandbox");
    fireEvent.click(await screen.findByRole("button", { name: "Copy CSS" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Couldn't copy to the clipboard");
  });

  it("on the Swatches export", async () => {
    failCopy();
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: "Save swatch" }));
    await screen.findByText("Swatch saved!");
    goTo("Swatches");
    await screen.findByText("Swatches History (1)");
    const button = await screen.findByRole("button", { name: /^Copy/ });
    fireEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't copy to the clipboard");
  });
});
