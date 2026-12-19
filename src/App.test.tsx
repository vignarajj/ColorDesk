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

beforeEach(() => {
  db = createTestDatabase();
  state.db = db;
  resetInvokeHandlers();
});

afterEach(() => {
  db.close();
});

/** Renders the app and waits for its mount-time settings load, so the first dynamic import has settled. */
async function renderApp() {
  const view = render(<App />);
  await waitFor(() => expect(vi.mocked(Database.load)).toHaveBeenCalled());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
  return view;
}

describe("ColorDesk Manager End-to-End Submodules", () => {
  it("renders all 5 navigation tabs and exercises Picker, Swatches, Sandbox, Extract, and Settings", async () => {
    await renderApp();

    // 1. Picker View: angle cycle, save swatch, save gradient, copy HEX
    const angleBtn = screen.getByTitle("Cycle gradient angle");
    expect(angleBtn).toHaveTextContent("135°");
    fireEvent.click(angleBtn);
    expect(angleBtn).toHaveTextContent("180°");

    fireEvent.click(screen.getByRole("button", { name: "Save swatch" }));
    expect(await screen.findByText("Swatch saved!")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save Gradient" }));
    expect(await screen.findByText("Gradient saved!")).toBeInTheDocument();

    // 2. Swatches View: search, import CSS, delete
    fireEvent.click(screen.getByRole("tab", { name: "Swatches" }));
    expect(await screen.findByText(/Swatches History/i)).toBeInTheDocument();

    // The swatch and gradient saved above are really stored, and search narrows the list.
    expect(await screen.findByText("Persian Green")).toBeInTheDocument();
    const searchInput = screen.getByLabelText("Search swatches");
    fireEvent.change(searchInput, { target: { value: "Persian" } });
    await waitFor(() => {
      expect(screen.getByText("Persian Green")).toBeInTheDocument();
    });
    fireEvent.change(searchInput, { target: { value: "no-such-color" } });
    await waitFor(() => {
      expect(screen.queryByText("Persian Green")).not.toBeInTheDocument();
    });
    fireEvent.change(searchInput, { target: { value: "" } });
    await waitFor(() => {
      expect(screen.getByText("Persian Green")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    const textarea = screen.getByPlaceholderText(/Paste CSS :root/i);
    fireEvent.change(textarea, {
      target: { value: ":root { --brand-cyan: #06B6D4; }" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Parse & Import Tokens" }));
    expect(await screen.findByText("brand-cyan")).toBeInTheDocument();

    // 3. Sandbox View: Fix Contrast, Shuffle Roles, Generate Dark Twin, Save Theme
    fireEvent.click(screen.getByRole("tab", { name: "Sandbox" }));
    expect(await screen.findByText("Live Component Sandbox")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fix Contrast" }));
    fireEvent.click(screen.getByRole("button", { name: "Shuffle Roles" }));
    fireEvent.click(screen.getByRole("button", { name: "Generate Dark Twin" }));
    fireEvent.click(screen.getByRole("button", { name: "Save theme" }));

    // 4. AI Extract View: Save Template, Load in Sandbox
    fireEvent.click(screen.getByRole("tab", { name: "AI Extract" }));
    expect(
      await screen.findByText("AI Website Brand Extractor")
    ).toBeInTheDocument();
    setInvokeHandler("extract_brand_palette", () => ({
      target: "https://acme.test",
      tokens: [{ role: "Primary", name: "Ink", hex: "#3366FF" }],
      rationale: "From the stylesheet.",
      sourceUsed: "css",
      status: "ai",
      warnings: [],
    }));
    fireEvent.change(screen.getByLabelText("Website URL or brand name"), {
      target: { value: "https://acme.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Extract" }));
    expect(await screen.findByText("Ink")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Template" }));
    expect(await screen.findByText("Saved")).toBeInTheDocument();

    // 5. Settings View: Model, Search Provider, Persona
    fireEvent.click(screen.getByRole("tab", { name: "Settings" }));
    expect(await screen.findByText("Ollama AI Settings")).toBeInTheDocument();
  });

  it("cycles appearance mode between dark, system, and light", async () => {
    const { container } = await renderApp();
    expect(screen.getByText("ColorDesk Manager")).toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: /Appearance:/i });
    expect(toggle).toHaveAttribute("aria-label", "Appearance: dark");

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-label", "Appearance: system");

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-label", "Appearance: light");
    expect(container.querySelector('[data-theme="light"]')).toBeInTheDocument();
  });
});
