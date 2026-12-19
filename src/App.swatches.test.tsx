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
const rows = () => db.select<{ hex: string; name: string; kind: string }>("SELECT hex, name, kind FROM swatches ORDER BY id");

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
  db.close();
});

describe("saving the same color twice", () => {
  it("says Already saved the second time and keeps one row", async () => {
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: "Save swatch" }));
    expect(await screen.findByText("Swatch saved!")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Swatch saved!")).not.toBeInTheDocument(), { timeout: 3000 });

    fireEvent.click(screen.getByRole("button", { name: "Save swatch" }));
    expect(await screen.findByText("Already saved")).toBeInTheDocument();
    expect(await rows()).toHaveLength(1);
  });

  it("does not save a picked color a second time when the user also presses Save", async () => {
    setInvokeHandler("pick_screen_color", () => ({
      hex: "#FF0000",
      oklch: [63, 0.26, 29],
      oklchCss: "oklch(63% 0.26 29)",
      displayP3Css: "color(display-p3 0.9175 0.2003 0.1386)",
      isWideGamut: false,
      sourceApp: "Figma",
      bundleId: "com.figma.Desktop",
    }));
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: /Pick Loupe/ }));
    await waitFor(async () => expect(await rows()).toHaveLength(1));

    fireEvent.click(screen.getByRole("button", { name: "Save swatch" }));
    expect(await screen.findByText("Already saved")).toBeInTheDocument();
    expect(await rows()).toHaveLength(1);
  });

  it("says Already saved for a gradient saved twice", async () => {
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: "Save Gradient" }));
    expect(await screen.findByText("Gradient saved!")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Gradient saved!")).not.toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByRole("button", { name: "Save Gradient" }));
    expect(await screen.findByText("Already saved")).toBeInTheDocument();
    expect((await rows()).filter((r) => r.kind === "gradient")).toHaveLength(1);
  });
});

describe("importing from the Swatches tab", () => {
  async function importText(text: string) {
    goTo("Swatches");
    fireEvent.click(await screen.findByRole("button", { name: "Import" }));
    fireEvent.change(screen.getByPlaceholderText(/Paste CSS :root/i), { target: { value: text } });
    fireEvent.click(screen.getByRole("button", { name: "Parse & Import Tokens" }));
  }

  it("saves short hex, drops alpha, and tells the user what it changed", async () => {
    await renderApp();
    await importText(":root { --brand: #abc; --glass: #11223344; --broken: #12345; }");

    await waitFor(async () => expect((await rows()).map((r) => r.hex)).toEqual(["#AABBCC", "#112233"]));
    const notice = await screen.findByRole("status");
    expect(notice).toHaveTextContent(/glass.*alpha/i);
    expect(notice).toHaveTextContent(/broken.*not a valid hex color/i);
  });

  it("reports colors it skipped because they were already saved", async () => {
    await renderApp();
    await importText(":root { --a: #111111; --b: #222222; }");
    await waitFor(async () => expect(await rows()).toHaveLength(2));
    await screen.findByText(/Imported 2/);

    fireEvent.click(await screen.findByRole("button", { name: "Import" }));
    fireEvent.change(screen.getByPlaceholderText(/Paste CSS :root/i), { target: { value: ":root { --a: #111111; --c: #333333; }" } });
    fireEvent.click(screen.getByRole("button", { name: "Parse & Import Tokens" }));

    await waitFor(async () => expect(await rows()).toHaveLength(3));
    expect(await screen.findByRole("status")).toHaveTextContent(/1 .*already saved/i);
  });
});

describe("the bookmark shows whether the color is saved", () => {
  const bookmark = () => screen.getByRole("button", { name: "Save swatch" });
  const insertOld = (hex: string, name: string, age = "-3 days") =>
    db.execute(
      `INSERT INTO swatches (hex, oklch, display_p3, name, source_app, created_at)
       VALUES ('${hex}', 'o', 'p', '${name}', 'Figma', datetime('now', '${age}'))`
    );

  it("is empty for a new color and filled once it is saved", async () => {
    await renderApp();
    await waitFor(() => expect(bookmark()).toHaveAttribute("aria-pressed", "false"));
    fireEvent.click(bookmark());
    await waitFor(() => expect(bookmark()).toHaveAttribute("aria-pressed", "true"));
  });

  it("is filled at once for a color that was saved on an earlier day", async () => {
    await insertOld("#00A389", "Persian Green");
    await renderApp();
    await waitFor(() => expect(bookmark()).toHaveAttribute("aria-pressed", "true"));
  });

  it("says Already saved and adds nothing when the earlier copy is a few minutes old", async () => {
    await insertOld("#00A389", "Persian Green", "-3 minutes");
    await renderApp();
    fireEvent.click(bookmark());
    expect(await screen.findByText("Already saved")).toBeInTheDocument();
    expect(await rows()).toHaveLength(1);
  });

  it("is filled right after a pick from the screen, which saves it by itself", async () => {
    setInvokeHandler("pick_screen_color", () => ({
      hex: "#FF0000",
      oklch: [63, 0.26, 29],
      oklchCss: "oklch(63% 0.26 29)",
      displayP3Css: "color(display-p3 0.9175 0.2003 0.1386)",
      isWideGamut: false,
      sourceApp: "Figma",
      bundleId: "com.figma.Desktop",
    }));
    await renderApp();
    await waitFor(() => expect(bookmark()).toHaveAttribute("aria-pressed", "false"));
    fireEvent.click(screen.getByRole("button", { name: /Pick Loupe/ }));
    await waitFor(async () => expect(await rows()).toHaveLength(1));
    await waitFor(() => expect(bookmark()).toHaveAttribute("aria-pressed", "true"));
  });

  it("is empty again after the swatch is deleted in the Swatches tab", async () => {
    await renderApp();
    fireEvent.click(bookmark());
    await waitFor(() => expect(bookmark()).toHaveAttribute("aria-pressed", "true"));

    goTo("Swatches");
    fireEvent.click(await screen.findByRole("button", { name: /^Delete / }));
    await waitFor(async () => expect(await rows()).toHaveLength(0));
    goTo("Picker");

    await waitFor(() => expect(bookmark()).toHaveAttribute("aria-pressed", "false"));
  });
});

describe("swatches saved twice before duplicates were prevented", () => {
  const insertRaw = (hex: string, name: string) =>
    db.execute(
      `INSERT INTO swatches (hex, oklch, display_p3, name, source_app) VALUES ('${hex}', 'o', 'p', '${name}', 'Figma')`
    );
  const removeButton = () => screen.findByRole("button", { name: "Remove duplicates" });

  it("offers nothing when there are none", async () => {
    await insertRaw("#111111", "a");
    await renderApp();
    goTo("Swatches");
    await screen.findByText(/Swatches History \(1\)/);
    expect(screen.queryByRole("button", { name: "Remove duplicates" })).not.toBeInTheDocument();
  });

  it("says how many there are and removes them on request, keeping the oldest copy", async () => {
    await insertRaw("#FA890F", "Apricot first");
    await insertRaw("#E98720", "Other");
    await insertRaw("#FA890F", "Apricot second");
    await renderApp();
    goTo("Swatches");

    expect(await screen.findByText(/1 duplicate swatch\b/)).toBeInTheDocument();
    fireEvent.click(await removeButton());

    expect(await screen.findByRole("status")).toHaveTextContent(/Removed 1 duplicate swatch.*oldest copy/i);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Remove duplicates" })).not.toBeInTheDocument());
    expect((await rows()).map((r) => r.name)).toEqual(["Apricot first", "Other"]);
    expect(await screen.findByText(/Swatches History \(2\)/)).toBeInTheDocument();
  });

  it("uses the plural for several", async () => {
    for (const name of ["a", "b", "c"]) await insertRaw("#FA890F", name);
    await renderApp();
    goTo("Swatches");
    expect(await screen.findByText(/2 duplicate swatches/)).toBeInTheDocument();
  });

  it("goes away when the extra copy is deleted by hand", async () => {
    await insertRaw("#FA890F", "one");
    await insertRaw("#FA890F", "two");
    await renderApp();
    goTo("Swatches");
    await removeButton();

    fireEvent.click((await screen.findAllByRole("button", { name: /^Delete / }))[0]);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Remove duplicates" })).not.toBeInTheDocument());
  });
});

it("pages saved colors and exports matches beyond the first 100 rows", async () => {
  await db.execute(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < 101)
    INSERT INTO swatches (hex,oklch,display_p3,name)
    SELECT printf('#%06X', i),'o','p','Color-' || i FROM n`);
  const copy = vi.fn();
  setInvokeHandler("copy_to_clipboard", copy);
  await renderApp();
  goTo("Swatches");
  await screen.findByText("Color-101");
  expect(screen.queryByText("Color-1")).toBeNull();
  fireEvent.click(screen.getByText("Next"));
  fireEvent.click(screen.getByText("Next"));
  expect(screen.getByText("Color-1")).toBeInTheDocument();
  fireEvent.click(screen.getByText("Copy All"));
  await waitFor(() => expect(copy).toHaveBeenCalled());
  expect(copy.mock.calls[0][0].text).toContain("#000065");
  expect(copy.mock.calls[0][0].text).toContain("#000001");
  fireEvent.change(screen.getByLabelText("Search swatches"), { target: { value: "Color-101" } });
  await screen.findByText("Swatches History (1)");
  expect(screen.queryByText("Next")).toBeNull();
});

it("reopens a saved gradient after restart with the exact copied CSS, including crossed stops", async () => {
  const copy = vi.fn();
  setInvokeHandler("copy_to_clipboard", copy);
  const view = render(<App />);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 40)); });
  const first = screen.getByRole("button", { name: "Gradient stop 0%" });
  for (let i = 0; i < 6; i++) fireEvent.keyDown(first, { key: "ArrowRight", shiftKey: true });
  fireEvent.click(screen.getByTitle("Cycle gradient angle"));
  fireEvent.click(screen.getByRole("button", { name: "Copy gradient CSS" }));
  await waitFor(() => expect(copy).toHaveBeenCalled());
  expect(await screen.findByText("Gradient copied!")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Save Gradient" }));
  await screen.findByText("Gradient saved!");
  const [saved] = await db.select<{ name: string; gradient_css: string }>("SELECT name, gradient_css FROM swatches");
  expect(saved.gradient_css).toBe(copy.mock.calls[0][0].text);
  view.unmount();
  await renderApp();
  goTo("Swatches");
  await screen.findByText("Swatches History (1)");
  fireEvent.click(await screen.findByText(saved.name));
  expect(await screen.findByTitle("Cycle gradient angle")).toHaveTextContent("180°");
  expect(screen.getByLabelText("Stop 1 hex")).toHaveValue("#14D8C4");
  fireEvent.click(screen.getByTitle(/Drag stops or click bar/));
  await waitFor(() => expect(copy).toHaveBeenCalledTimes(2));
  expect(copy.mock.calls[1][0].text).toBe(saved.gradient_css);
});

it("never saves or copies a gradient with an incomplete middle color", async () => {
  const copy = vi.fn();
  setInvokeHandler("copy_to_clipboard", copy);
  await renderApp();
  fireEvent.change(screen.getByLabelText("Stop 2 hex"), { target: { value: "#12" } });
  fireEvent.click(screen.getByTitle(/Drag stops or click bar/));
  fireEvent.click(screen.getByRole("button", { name: "Save Gradient" }));
  expect(await screen.findByText(/six hex digits/i)).toBeInTheDocument();
  expect(copy).not.toHaveBeenCalled();
  expect(await rows()).toEqual([]);
});
