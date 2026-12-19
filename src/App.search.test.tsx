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

const result = {
  target: "Stripe",
  tokens: [{ role: "Primary", name: "Ink", hex: "#3366FF" }],
  rationale: "x",
  sourceUsed: "model",
  status: "ai",
  warnings: [],
};

async function renderApp() {
  render(<App />);
  await waitFor(() => expect(vi.mocked(Database.load)).toHaveBeenCalled());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
}

const goTo = (tab: string) => fireEvent.click(screen.getByRole("tab", { name: tab }));
const findSearchSelect = async () =>
  (await screen.findByLabelText("Search Grounding Provider")) as HTMLSelectElement;

/** Runs an extraction and returns the arguments the backend was called with. */
async function extractAndCaptureArgs() {
  const calls: Array<Record<string, unknown>> = [];
  setInvokeHandler("extract_brand_palette", (args) => {
    calls.push(args);
    return result;
  });
  goTo("AI Extract");
  fireEvent.change(await screen.findByLabelText("Website URL or brand name"), { target: { value: "Stripe" } });
  fireEvent.click(screen.getByRole("button", { name: "Extract" }));
  await screen.findByText("Ink");
  return calls;
}

beforeEach(() => {
  db = createTestDatabase();
  state.db = db;
  resetInvokeHandlers();
});

afterEach(() => {
  db.close();
});

describe("web search is off until the user turns it on", () => {
  it("defaults a fresh install to offline", async () => {
    await renderApp();
    goTo("Settings");
    expect((await findSearchSelect()).value).toBe("offline");
  });

  it("asks the backend for no search on a fresh install", async () => {
    await renderApp();
    const calls = await extractAndCaptureArgs();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ searchMode: "offline" });
  });

  it("keeps a choice the user already saved", async () => {
    await db.execute("INSERT INTO app_settings (key, value) VALUES ('searchMode', 'duckduckgo')");
    await renderApp();
    goTo("Settings");
    await waitFor(async () => expect((await findSearchSelect()).value).toBe("duckduckgo"));
    goTo("AI Extract");
    const calls = await extractAndCaptureArgs();
    expect(calls[0]).toMatchObject({ searchMode: "duckduckgo" });
  });

  it("saves the choice when the user opts in", async () => {
    await renderApp();
    goTo("Settings");
    fireEvent.change(await findSearchSelect(), { target: { value: "duckduckgo" } });
    await waitFor(async () =>
      expect(await db.select("SELECT value FROM app_settings WHERE key = 'searchMode'")).toEqual([{ value: "duckduckgo" }])
    );
    goTo("AI Extract");
    const calls = await extractAndCaptureArgs();
    expect(calls[0]).toMatchObject({ searchMode: "duckduckgo" });
  });
});

describe("Settings says exactly what leaves the computer", () => {
  it("states that offline mode sends nothing to a search engine", async () => {
    await renderApp();
    goTo("Settings");
    expect(await screen.findByText(/Nothing is sent to a search engine/)).toBeInTheDocument();
    expect(screen.queryByText(/html\.duckduckgo\.com/)).not.toBeInTheDocument();
  });

  it("states what DuckDuckGo grounding sends and to whom", async () => {
    await renderApp();
    goTo("Settings");
    fireEvent.change(await findSearchSelect(), { target: { value: "duckduckgo" } });
    const note = await screen.findByText(/html\.duckduckgo\.com/);
    expect(note).toHaveTextContent(/name or web address you extract/);
    expect(note).toHaveTextContent(/brand color palette hex/);
    expect(screen.queryByText(/Nothing is sent to a search engine/)).not.toBeInTheDocument();
  });
});
