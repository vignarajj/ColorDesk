import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import Database from "@tauri-apps/plugin-sql";
import { createTestDatabase, type TestDatabase } from "./test-support/sqlite.mjs";
import { resetInvokeHandlers, setInvokeHandler } from "./test-support/fakeInvoke";
import App from "./App";

const state = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("@tauri-apps/plugin-sql", () => ({
  default: { load: vi.fn(async () => state.db) },
}));
// Synchronous factory: an async one lets concurrent first imports resolve to the real module.
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (command: string, args?: Record<string, unknown>) =>
    import("./test-support/fakeInvoke").then((m) => m.fakeInvoke(command, args)),
}));

let db: TestDatabase;

type Row = { hex: string; oklch: string; display_p3: string; kind: string; is_wide_gamut: number };
const savedRows = () =>
  db.select<Row>("SELECT hex, oklch, display_p3, kind, is_wide_gamut FROM swatches ORDER BY id");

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

describe("color values always belong to the color shown", () => {
  it("shows the OKLCH of the starting color, not a made-up value", async () => {
    await renderApp();
    expect(await screen.findByText("oklch(for #00A389)")).toBeInTheDocument();
  });

  it("survives a malformed color_info response and shows a placeholder instead of crashing", async () => {
    setInvokeHandler("color_info", () => undefined);
    await renderApp();
    expect(screen.getByText("sRGB")).toBeInTheDocument();
    expect(screen.getAllByText("…").length).toBeGreaterThan(0);
    // The rest of the app keeps working.
    fireEvent.change(screen.getByLabelText("Stop 1 hex"), { target: { value: "#112233" } });
    expect(screen.getByLabelText("Stop 1 hex")).toHaveValue("#112233");
  });

  it("updates the OKLCH pill when a typed stop hex changes the color", async () => {
    await renderApp();
    fireEvent.change(screen.getByLabelText("Stop 1 hex"), { target: { value: "#112233" } });
    expect(await screen.findByText("oklch(for #112233)")).toBeInTheDocument();
    expect(screen.queryByText("oklch(for #00A389)")).not.toBeInTheDocument();
  });

  it("updates the OKLCH pill when a gradient stop is selected", async () => {
    await renderApp();
    fireEvent.focus(screen.getByLabelText("Stop 2 hex"));
    expect(await screen.findByText("oklch(for #14D8C4)")).toBeInTheDocument();
  });

  it("updates the OKLCH pill when a swatch is selected, deriving values for placeholder rows", async () => {
    // Pretend the startup repair already ran, so the placeholder row below is still a placeholder.
    await db.execute("INSERT INTO app_settings (key, value) VALUES ('repair_placeholder_colors_v1', 'done')");
    await db.execute(
      `INSERT INTO swatches (hex, oklch, display_p3, name, source_app)
       VALUES ('#123456', 'oklch(60% 0.15 200)', 'color(display-p3)', 'Placeholder Swatch', 'Imported')`
    );
    await db.execute(
      `INSERT INTO swatches (hex, oklch, display_p3, is_wide_gamut, name)
       VALUES ('#FF0000', 'oklch(63% 0.26 29)', 'color(display-p3 1.0000 0.0000 0.0000)', 1, 'Real Wide Swatch')`
    );
    await renderApp();

    goTo("Swatches");
    fireEvent.click(await screen.findByText("Placeholder Swatch"));
    expect(await screen.findByText("oklch(for #123456)")).toBeInTheDocument();

    goTo("Swatches");
    fireEvent.click(await screen.findByText("Real Wide Swatch"));
    // Real stored values are kept as they are, and the wide-gamut flag is honored.
    expect(await screen.findByText("oklch(63% 0.26 29)")).toBeInTheDocument();
    expect(screen.getByText("Display-P3 (wide)")).toBeInTheDocument();
  });

  it("labels the gamut truthfully: sRGB normally, Display-P3 (wide) only for wide-gamut picks", async () => {
    await renderApp();
    expect(screen.getByText("sRGB")).toBeInTheDocument();
    expect(screen.queryByText("Display-P3 (wide)")).not.toBeInTheDocument();

    setInvokeHandler("pick_screen_color", () => ({
      hex: "#FF0000",
      oklch: [63, 0.26, 29],
      oklchCss: "oklch(63% 0.26 29)",
      displayP3Css: "color(display-p3 0.9175 0.2003 0.1386)",
      isWideGamut: true,
      sourceApp: "Figma",
      bundleId: "com.figma.Desktop",
    }));
    fireEvent.click(screen.getByRole("button", { name: /Pick Loupe/ }));

    expect(await screen.findByText("Display-P3 (wide)")).toBeInTheDocument();
    expect(await screen.findByText("oklch(63% 0.26 29)")).toBeInTheDocument();
    await waitFor(async () => expect(await savedRows()).toHaveLength(1));
    // The sampler's own Display-P3 value is stored, not a re-derived one.
    expect(await savedRows()).toEqual([
      {
        hex: "#FF0000",
        oklch: "oklch(63% 0.26 29)",
        display_p3: "color(display-p3 0.9175 0.2003 0.1386)",
        kind: "solid",
        is_wide_gamut: 1,
      },
    ]);
  });
});

describe("saved rows hold real color values", () => {
  it("stores OKLCH and Display-P3 for the current color when a swatch is saved", async () => {
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: "Save swatch" }));
    expect(await screen.findByText("Swatch saved!")).toBeInTheDocument();

    expect(await savedRows()).toEqual([
      {
        hex: "#00A389",
        oklch: "oklch(for #00A389)",
        display_p3: "color(display-p3 for #00A389)",
        kind: "solid",
        is_wide_gamut: 0,
      },
    ]);
  });

  it("stores the first stop's own color values when a gradient is saved", async () => {
    await renderApp();
    fireEvent.change(screen.getByLabelText("Stop 1 hex"), { target: { value: "#223344" } });
    await screen.findByText("oklch(for #223344)");
    fireEvent.click(screen.getByRole("button", { name: "Save Gradient" }));
    expect(await screen.findByText("Gradient saved!")).toBeInTheDocument();

    const [row] = await savedRows();
    expect(row).toMatchObject({
      hex: "#223344",
      kind: "gradient",
      oklch: "oklch(for #223344)",
      display_p3: "color(display-p3 for #223344)",
    });
  });

  it("does not save a swatch when its color values cannot be derived", async () => {
    setInvokeHandler("color_info", () => {
      throw new Error("color service unavailable");
    });
    await renderApp();
    fireEvent.click(screen.getByRole("button", { name: "Save swatch" }));

    expect(await screen.findByText(/Couldn't save the swatch: color service unavailable/)).toBeInTheDocument();
    expect(screen.queryByText("Swatch saved!")).not.toBeInTheDocument();
    expect(await savedRows()).toEqual([]);
  });

  it("stores derived values for imported tokens", async () => {
    await renderApp();
    goTo("Swatches");
    fireEvent.click(await screen.findByRole("button", { name: "Import" }));
    fireEvent.change(screen.getByPlaceholderText(/Paste CSS :root/i), {
      target: { value: ":root { --brand-cyan: #06B6D4; --brand-ink: #0B0D12; }" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Parse & Import Tokens" }));

    await waitFor(async () => expect(await savedRows()).toHaveLength(2));
    expect(await savedRows()).toEqual([
      { hex: "#06B6D4", oklch: "oklch(for #06B6D4)", display_p3: "color(display-p3 for #06B6D4)", kind: "solid", is_wide_gamut: 0 },
      { hex: "#0B0D12", oklch: "oklch(for #0B0D12)", display_p3: "color(display-p3 for #0B0D12)", kind: "solid", is_wide_gamut: 0 },
    ]);
  });

  it("stores derived values for tokens exported from AI Extract", async () => {
    await renderApp();
    setInvokeHandler("extract_brand_palette", () => ({
      target: "https://acme.test",
      tokens: ["#0A0B0C", "#141821", "#3366FF", "#2A9D8F"].map((hex, i) => ({
        role: ["Surface", "Card", "Primary", "Accent"][i],
        name: `Token ${i}`,
        hex,
      })),
      rationale: "From the stylesheet.",
      sourceUsed: "css",
      status: "ai",
      warnings: [],
    }));
    goTo("AI Extract");
    fireEvent.change(await screen.findByLabelText("Website URL or brand name"), {
      target: { value: "https://acme.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Extract" }));
    await screen.findByText("Token 0");
    fireEvent.click(screen.getByRole("button", { name: "Export" }));

    await waitFor(async () => expect(await savedRows()).toHaveLength(4));
    for (const row of await savedRows()) {
      expect(row.oklch).toBe(`oklch(for ${row.hex})`);
      expect(row.display_p3).toBe(`color(display-p3 for ${row.hex})`);
    }
  });
});
