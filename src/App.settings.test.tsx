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
let settingWrites: Array<{ key: string; value: string }>;

/** The real database, with every write to app_settings recorded. */
function countingDb(real: TestDatabase) {
  return {
    select: real.select,
    execute: (sql: string, params?: unknown[]) => {
      if (/INSERT INTO app_settings/i.test(sql) && params) {
        settingWrites.push({ key: String(params[0]), value: String(params[1]) });
      }
      return real.execute(sql, params);
    },
  };
}

async function renderApp() {
  const view = render(<App />);
  await waitFor(() => expect(vi.mocked(Database.load)).toHaveBeenCalled());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
  return view;
}

const goTo = (tab: string) => fireEvent.click(screen.getByRole("tab", { name: tab }));
const findSelect = async (label: string) => (await screen.findByLabelText(label)) as HTMLSelectElement;
const writesFor = (key: string) => settingWrites.filter((w) => w.key === key);
const stored = async (key: string) =>
  (await db.select<{ value: string }>("SELECT value FROM app_settings WHERE key = $1", [key])).map((r) => r.value);

beforeEach(() => {
  db = createTestDatabase();
  settingWrites = [];
  state.db = countingDb(db);
  resetInvokeHandlers();
});

afterEach(() => {
  db.close();
});

describe("search provider choices", () => {
  it("offers only the providers that exist", async () => {
    await renderApp();
    goTo("Settings");
    const select = await findSelect("Search Grounding Provider");
    expect([...select.options].map((o) => o.textContent)).toEqual(["DuckDuckGo Grounding", "Offline-Only Mode"]);
  });

  it("moves a saved SearXNG choice to offline, on screen and in the database", async () => {
    await db.execute("INSERT INTO app_settings (key, value) VALUES ('searchMode', 'searxng')");
    await renderApp();
    goTo("Settings");
    await waitFor(async () => expect((await findSelect("Search Grounding Provider")).value).toBe("offline"));
    await waitFor(async () => expect(await stored("searchMode")).toEqual(["offline"]));
  });

  it("treats an unknown saved provider as offline", async () => {
    await db.execute("INSERT INTO app_settings (key, value) VALUES ('searchMode', 'some-future-engine')");
    await renderApp();
    goTo("Settings");
    await waitFor(async () => expect((await findSelect("Search Grounding Provider")).value).toBe("offline"));
  });

  it("keeps a saved DuckDuckGo choice", async () => {
    await db.execute("INSERT INTO app_settings (key, value) VALUES ('searchMode', 'duckduckgo')");
    await renderApp();
    goTo("Settings");
    await waitFor(async () => expect((await findSelect("Search Grounding Provider")).value).toBe("duckduckgo"));
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(writesFor("searchMode")).toEqual([]);
  });
});

describe("the persona setting says what it does", () => {
  it("is labelled as an AI Extract setting, not a naming one", async () => {
    await renderApp();
    goTo("Settings");
    expect(await screen.findByLabelText("Extractor Persona")).toBeInTheDocument();
    expect(screen.queryByText("Naming Persona")).not.toBeInTheDocument();
    expect(screen.getByText(/Only used by AI Extract/)).toBeInTheDocument();
  });
});

describe("settings are written once per change, not once per keystroke", () => {
  it("writes the Ollama host once for a typed address", async () => {
    await renderApp();
    goTo("Settings");
    const input = await screen.findByLabelText("Ollama Host URL");
    const typed = "http://192.168.1.20:11434";
    for (let i = 1; i <= typed.length; i++) {
      fireEvent.change(input, { target: { value: typed.slice(0, i) } });
    }
    await waitFor(async () => expect(await stored("ollamaHost")).toEqual([typed]), { timeout: 3000 });
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(writesFor("ollamaHost")).toHaveLength(1);
  });

  it("keeps different settings independent", async () => {
    await renderApp();
    goTo("Settings");
    fireEvent.change(await findSelect("Search Grounding Provider"), { target: { value: "duckduckgo" } });
    fireEvent.change(await findSelect("Extractor Persona"), { target: { value: "editorial-brand" } });
    await waitFor(async () => {
      expect(await stored("searchMode")).toEqual(["duckduckgo"]);
      expect(await stored("persona")).toEqual(["editorial-brand"]);
    }, { timeout: 3000 });
  });

  it("saves a pending change when the window is hidden before the delay ends", async () => {
    await renderApp();
    goTo("Settings");
    fireEvent.change(await screen.findByLabelText("Ollama Host URL"), { target: { value: "http://10.0.0.5:11434" } });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(async () => expect(await stored("ollamaHost")).toEqual(["http://10.0.0.5:11434"]), { timeout: 1000 });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  });

  it("saves a pending change when the app unmounts", async () => {
    const view = await renderApp();
    goTo("Settings");
    fireEvent.change(await screen.findByLabelText("Ollama Host URL"), { target: { value: "http://10.0.0.6:11434" } });
    view.unmount();
    await waitFor(async () => expect(await stored("ollamaHost")).toEqual(["http://10.0.0.6:11434"]), { timeout: 1000 });
  });
});
