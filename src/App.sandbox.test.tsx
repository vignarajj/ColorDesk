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
const sandbox = () => screen.getByTestId("sandbox");
const side = (name: "Light" | "Dark") => screen.getByRole("button", { name });
const surface = () => sandbox().style.backgroundColor;

beforeEach(() => {
  db = createTestDatabase();
  state.db = db;
  resetInvokeHandlers();
});

afterEach(() => {
  db.close();
});

describe("the sandbox has a light side and a dark side", () => {
  async function openSandbox() {
    await renderApp();
    goTo("Sandbox");
    await screen.findByText("Live Component Sandbox");
  }

  it("opens on the light side", async () => {
    await openSandbox();
    expect(side("Light")).toHaveAttribute("aria-pressed", "true");
    expect(sandbox()).toHaveAttribute("data-mode", "light");
  });

  it("shows a dark palette when Dark is pressed, and the same light one again when Light is", async () => {
    await openSandbox();
    const lightSurface = surface();

    fireEvent.click(side("Dark"));
    expect(sandbox()).toHaveAttribute("data-mode", "dark");
    expect(surface()).not.toBe(lightSurface);

    fireEvent.click(side("Light"));
    expect(surface()).toBe(lightSurface);
  });

  it("keeps the side that was chosen when the tab is left and entered again", async () => {
    await openSandbox();
    fireEvent.click(side("Dark"));
    const darkSurface = surface();
    goTo("Picker");
    goTo("Sandbox");
    await screen.findByText("Live Component Sandbox");
    expect(sandbox()).toHaveAttribute("data-mode", "dark");
    expect(surface()).toBe(darkSurface);
  });

  it("gives an edited brand color to both sides", async () => {
    await openSandbox();
    fireEvent.change(screen.getByLabelText("Edit primary color"), { target: { value: "#112233" } });
    fireEvent.click(side("Dark"));
    expect(screen.getByLabelText("Edit primary color")).toHaveValue("#112233");
    fireEvent.click(side("Light"));
    expect(screen.getByLabelText("Edit primary color")).toHaveValue("#112233");
  });

  it("Generate Dark Twin shows the dark side", async () => {
    await openSandbox();
    fireEvent.click(screen.getByRole("button", { name: "Generate Dark Twin" }));
    expect(sandbox()).toHaveAttribute("data-mode", "dark");
  });

  it("opens on the dark side when a dark brand is applied from AI Extract", async () => {
    setInvokeHandler("extract_brand_palette", () => ({
      target: "https://dark.test",
      tokens: [
        { role: "Surface", name: "Night", hex: "#0A0B0C" },
        { role: "Card", name: "Panel", hex: "#15171B" },
        { role: "Primary", name: "Ink", hex: "#3366FF" },
      ],
      rationale: "from the page",
      sourceUsed: "css",
      status: "ai",
      warnings: [],
    }));
    await renderApp();
    goTo("AI Extract");
    fireEvent.change(await screen.findByLabelText("Website URL or brand name"), { target: { value: "https://dark.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Extract" }));
    await screen.findByText("Night");
    fireEvent.click(screen.getByRole("button", { name: "Sandbox" }));

    await screen.findByText("Live Component Sandbox");
    expect(sandbox()).toHaveAttribute("data-mode", "dark");
    expect(surface()).toBe("rgb(10, 11, 12)");
    fireEvent.click(side("Light"));
    expect(surface()).not.toBe("rgb(10, 11, 12)");
  });
});

describe("a model that swapped the name and the role of its colors", () => {
  const SWAPPED = {
    target: "https://netflix.test",
    tokens: [
      { role: "Background_Dark_Primary", name: "Surface", hex: "#0A0B0C" },
      { role: "Card", name: "Panel", hex: "#15171B" },
      { role: "Brand_Primary_Red", name: "Primary", hex: "#E50914" },
    ],
    rationale: "from the page",
    sourceUsed: "css",
    status: "ai",
    warnings: [],
  };

  async function extractSwapped() {
    setInvokeHandler("extract_brand_palette", () => SWAPPED);
    await renderApp();
    goTo("AI Extract");
    fireEvent.change(await screen.findByLabelText("Website URL or brand name"), { target: { value: "https://netflix.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Extract" }));
    await screen.findByText("Panel");
  }

  it("shows the descriptive name as the title and the role under it", async () => {
    await extractSwapped();
    expect(screen.getByText("Background_Dark_Primary")).toBeInTheDocument();
    expect(screen.getByText("#0A0B0C • Surface")).toBeInTheDocument();
    expect(screen.getByText("#E50914 • Primary")).toBeInTheDocument();
  });

  it("fills the sandbox slots by the real roles, not by words in the name", async () => {
    await extractSwapped();
    fireEvent.click(screen.getByRole("button", { name: "Sandbox" }));
    await screen.findByText("Live Component Sandbox");
    expect(surface()).toBe("rgb(10, 11, 12)");
    expect(screen.getByLabelText("Edit primary color")).toHaveValue("#e50914");
  });

  it("opens a template saved before the fix with its roles put right", async () => {
    await db.execute(
      "INSERT INTO templates (title, source_url, tokens_json, rationale) VALUES ('Netflix', 'https://netflix.test', $1, 'r')",
      [JSON.stringify(SWAPPED.tokens)]
    );
    await renderApp();
    goTo("AI Extract");
    fireEvent.click(await screen.findByRole("button", { name: /Saved templates/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Open Netflix" }));
    expect(await screen.findByText("#0A0B0C • Surface")).toBeInTheDocument();
  });
});

describe("saved themes", () => {
  const LEGACY = { surface: "#F1F5F9", card: "#FFFFFF", text: "#0F172A", primary: "#AA1122", secondary: "#00A389", accent: "#FF6B57" };
  const opener = (count: number) => screen.getByRole("button", { name: `Saved themes (${count})` });
  const primary = () => screen.getByLabelText("Edit primary color");

  async function openSandbox() {
    await renderApp();
    goTo("Sandbox");
    await screen.findByText("Live Component Sandbox");
  }
  const saveTheme = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save theme" }));
    await waitFor(async () => expect((await db.select("SELECT id FROM component_themes")).length).toBeGreaterThan(0));
  };

  it("lists nothing at first, and says how to keep one", async () => {
    await openSandbox();
    fireEvent.click(await screen.findByRole("button", { name: "Saved themes (0)" }));
    expect(await screen.findByText(/No saved themes yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByText("Live Component Sandbox")).toBeInTheDocument();
  });

  it("brings back both sides and the side that was shown", async () => {
    await openSandbox();
    fireEvent.click(side("Dark"));
    fireEvent.change(primary(), { target: { value: "#112233" } });
    const darkSurface = surface();
    await saveTheme();
    await screen.findByRole("button", { name: "Saved themes (1)" });

    // Change everything the theme holds.
    fireEvent.click(side("Light"));
    fireEvent.change(primary(), { target: { value: "#998877" } });

    fireEvent.click(opener(1));
    fireEvent.click(await screen.findByRole("button", { name: /^Open Theme/ }));

    expect(await screen.findByText("Live Component Sandbox")).toBeInTheDocument();
    expect(sandbox()).toHaveAttribute("data-mode", "dark");
    expect(surface()).toBe(darkSurface);
    expect(primary()).toHaveValue("#112233");
    fireEvent.click(side("Light"));
    expect(primary()).toHaveValue("#112233");
  });

  it("says Already saved the second time and keeps one theme", async () => {
    await openSandbox();
    await saveTheme();
    fireEvent.click(screen.getByRole("button", { name: "Save theme" }));
    expect(await screen.findByText("Already saved")).toBeInTheDocument();
    expect(await db.select("SELECT id FROM component_themes")).toHaveLength(1);
  });

  it("opens a theme saved by an older version as one palette", async () => {
    await db.execute("INSERT INTO component_themes (name, mode, palette_json) VALUES ('Old', 'custom', $1)", [JSON.stringify(LEGACY)]);
    await openSandbox();
    fireEvent.click(await screen.findByRole("button", { name: "Saved themes (1)" }));
    fireEvent.click(await screen.findByRole("button", { name: "Open Old" }));
    expect(await screen.findByText("Live Component Sandbox")).toBeInTheDocument();
    expect(primary()).toHaveValue("#aa1122");
    expect(sandbox()).toHaveAttribute("data-mode", "light");
  });

  it("cannot open a theme whose stored colors are damaged, but can delete it", async () => {
    await db.execute("INSERT INTO component_themes (name, mode, palette_json) VALUES ('Broken', 'custom', 'not json')");
    await openSandbox();
    fireEvent.click(await screen.findByRole("button", { name: "Saved themes (1)" }));
    expect(await screen.findByRole("button", { name: "Open Broken" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Delete theme Broken" }));
    await waitFor(async () => expect(await db.select("SELECT id FROM component_themes")).toHaveLength(0));
    expect(await screen.findByText(/No saved themes yet/)).toBeInTheDocument();
  });

  it("counts a theme at once after it is saved", async () => {
    await openSandbox();
    await saveTheme();
    expect(await screen.findByRole("button", { name: "Saved themes (1)" })).toBeInTheDocument();
  });
});
