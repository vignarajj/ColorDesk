import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import Database from "@tauri-apps/plugin-sql";
import { createTestDatabase, listDir, type TestDatabase } from "./test-support/sqlite.mjs";
import App from "./App";

const state = vi.hoisted(() => ({
  db: null as unknown,
  loadError: null as unknown,
  dir: "",
  pathError: null as unknown,
}));

vi.mock("@tauri-apps/plugin-sql", () => ({
  default: {
    load: vi.fn(async () => {
      if (state.loadError) throw state.loadError;
      return state.db;
    }),
  },
}));
// Synchronous factory: an async one lets concurrent first imports resolve to the real module.
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (command: string, args?: Record<string, unknown>) =>
    import("./test-support/fakeInvoke").then((m) => m.fakeInvoke(command, args)),
}));
vi.mock("@tauri-apps/api/path", () => ({
  appConfigDir: async () => {
    if (state.pathError) throw state.pathError;
    return state.dir;
  },
  join: async (...parts: string[]) => parts.join("/"),
}));

let db: TestDatabase;

const P3_PLACEHOLDER = "color(display-p3)";
const backups = () => listDir(state.dir).filter((name) => name.startsWith("colormanager.db.bak-"));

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
  state.loadError = null;
  state.pathError = null;
  state.dir = db.path.replace(/\/colormanager\.db$/, "");
});

afterEach(() => {
  db.close();
});

describe("startup repair of placeholder colors", () => {
  it("repairs old swatches after taking a backup, then does not run again", async () => {
    await db.execute(
      `INSERT INTO swatches (hex, oklch, display_p3, name) VALUES ('#0BBBA3', 'oklch(71% 0.13 179)', $1, 'Old pick')`,
      [P3_PLACEHOLDER]
    );
    await renderApp();

    await waitFor(async () =>
      expect(await db.select("SELECT display_p3 FROM swatches")).toEqual([
        { display_p3: "color(display-p3 for #0BBBA3)" },
      ])
    );
    expect(backups()).toHaveLength(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(await db.select("SELECT value FROM app_settings WHERE key = 'repair_placeholder_colors_v1'")).toEqual([
      { value: "done" },
    ]);
  });

  it("does nothing, and shows nothing, for a database without placeholders", async () => {
    await db.execute(
      `INSERT INTO swatches (hex, oklch, display_p3, name) VALUES ('#0BBBA3', 'oklch(71% 0.13 179)', 'color(display-p3 0.2 0.7 0.6)', 'Good')`
    );
    await renderApp();

    expect(backups()).toEqual([]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(await db.select("SELECT key FROM app_settings")).toEqual([]);
  });

  it("tells the user when the repair cannot run, and leaves the swatches as they were", async () => {
    await db.execute(
      `INSERT INTO swatches (hex, oklch, display_p3, name) VALUES ('#0BBBA3', 'oklch(71% 0.13 179)', $1, 'Old pick')`,
      [P3_PLACEHOLDER]
    );
    state.pathError = new Error("config folder unavailable");
    await renderApp();

    expect(await screen.findByText(/Couldn't repair saved colors: config folder unavailable/)).toBeInTheDocument();
    expect(await db.select("SELECT display_p3 FROM swatches")).toEqual([{ display_p3: P3_PLACEHOLDER }]);
    expect(backups()).toEqual([]);
  });

  it("does not attempt a repair when the database could not be read at all", async () => {
    state.loadError = new Error("database is locked");
    await renderApp();

    expect(await screen.findByText(/Couldn't load saved settings/)).toBeInTheDocument();
    expect(screen.queryByText(/Couldn't repair saved colors/)).not.toBeInTheDocument();
    expect(backups()).toEqual([]);
  });
});
