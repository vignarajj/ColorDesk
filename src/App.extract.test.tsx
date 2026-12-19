import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

const aiResult = {
  target: "https://acme.test",
  tokens: [
    { role: "Surface", name: "Night", hex: "#0A0B0C" },
    { role: "Primary", name: "Ink", hex: "#3366FF" },
  ],
  rationale: "Chosen from the stylesheet.",
  sourceUsed: "css",
  status: "ai",
  warnings: [],
};

const heuristicResult = {
  target: "Stripe",
  tokens: [
    { role: "Surface", name: "bg", hex: "#101820" },
    { role: "Primary", name: "Primary", hex: "#7A5CFF" },
  ],
  rationale: "Picked from 2 distinct colors found in the search results.",
  sourceUsed: "search",
  status: "heuristic",
  warnings: ["Ollama is unavailable (couldn't reach Ollama at http://localhost:11434). These colors were picked by fixed rules, not by the model."],
};

async function renderApp() {
  render(<App />);
  await waitFor(() => expect(vi.mocked(Database.load)).toHaveBeenCalled());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
}

async function openExtract() {
  await renderApp();
  fireEvent.click(screen.getByRole("tab", { name: "AI Extract" }));
  await screen.findByText("AI Website Brand Extractor");
}

const urlBox = () => screen.getByLabelText("Website URL or brand name");
const extractButton = () => screen.getByRole("button", { name: "Extract" });
// "Sandbox" is also a tab, so the result actions are looked up inside their own group.
const action = (name: string) =>
  within(screen.getByRole("group", { name: "Extraction actions" })).getByRole("button", { name });

async function extractWith(input: string) {
  fireEvent.change(urlBox(), { target: { value: input } });
  fireEvent.click(extractButton());
}

beforeEach(() => {
  db = createTestDatabase();
  state.db = db;
  resetInvokeHandlers();
});

afterEach(() => {
  db.close();
});

describe("AI Extract before anything has been extracted", () => {
  it("shows an empty state and no made-up brand", async () => {
    await openExtract();

    expect(screen.getByText(/Enter a website URL, brand name, or CSS/)).toBeInTheDocument();
    expect(urlBox()).toHaveValue("");
    expect(screen.queryByText(/Linear/)).not.toBeInTheDocument();
    expect(screen.queryByText("Surface Obsidian")).not.toBeInTheDocument();
    expect(screen.queryByText("#5E6AD2", { exact: false })).not.toBeInTheDocument();
  });

  it("cannot save, send to the sandbox, or export anything", async () => {
    await openExtract();

    for (const name of ["Template", "Sandbox", "Export"]) {
      expect(action(name)).toBeDisabled();
    }
    expect(await db.select("SELECT id FROM templates")).toEqual([]);
  });
});

describe("typing into the address box", () => {
  it("does not capitalize, autocorrect, spell-check or autofill what is typed", async () => {
    await openExtract();
    expect(urlBox()).toHaveAttribute("autocapitalize", "off");
    expect(urlBox()).toHaveAttribute("autocorrect", "off");
    expect(urlBox()).toHaveAttribute("autocomplete", "off");
    expect(urlBox()).toHaveAttribute("spellcheck", "false");
  });
});

describe("AI Extract with a model result", () => {
  it("passes the input and settings to the backend and shows the result", async () => {
    const calls: Array<Record<string, unknown>> = [];
    setInvokeHandler("extract_brand_palette", (args) => {
      calls.push(args);
      return aiResult;
    });
    await openExtract();

    await extractWith("https://acme.test");

    expect(await screen.findByText("Night")).toBeInTheDocument();
    expect(screen.getByText("Ink")).toBeInTheDocument();
    expect(screen.getByText("Chosen from the stylesheet.")).toBeInTheDocument();
    expect(screen.queryByText(/Heuristic/)).not.toBeInTheDocument();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ targetInput: "https://acme.test", ollamaHost: "http://localhost:11434" });
    for (const name of ["Template", "Sandbox", "Export"]) {
      expect(action(name)).toBeEnabled();
    }
  });

  it("says where the colors came from in plain words", async () => {
    setInvokeHandler("extract_brand_palette", () => aiResult);
    await openExtract();
    await extractWith("https://acme.test");
    expect(await screen.findByText("page CSS")).toBeInTheDocument();
  });

  it("says so when the model only had the name to go on", async () => {
    setInvokeHandler("extract_brand_palette", () => ({
      ...aiResult,
      sourceUsed: "model",
      warnings: ["No colors were found in the name you entered, so the model answered from its own knowledge. Verify these colors."],
    }));
    await openExtract();
    await extractWith("Acme");

    expect(await screen.findByText("model knowledge only")).toBeInTheDocument();
    expect(screen.getByText(/answered from its own knowledge/)).toBeInTheDocument();
  });

  it("saves the template and exports swatches for a real result", async () => {
    setInvokeHandler("extract_brand_palette", () => aiResult);
    await openExtract();
    await extractWith("https://acme.test");
    await screen.findByText("Night");

    fireEvent.click(action("Template"));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(await db.select("SELECT title, source_url FROM templates")).toEqual([
      { title: "https://acme.test", source_url: "https://acme.test" },
    ]);

    fireEvent.click(action("Export"));
    await waitFor(async () =>
      expect((await db.select("SELECT hex FROM swatches ORDER BY id")).map((r) => (r as { hex: string }).hex)).toEqual([
        "#0A0B0C",
        "#3366FF",
      ])
    );
  });
});

describe("saved templates", () => {
  const savedButton = () => screen.getByRole("button", { name: /^Saved templates/ });
  const templateRows = () => db.select<{ title: string }>("SELECT title FROM templates ORDER BY id");

  async function extractAndSave(input = "https://acme.test") {
    setInvokeHandler("extract_brand_palette", () => ({ ...aiResult, target: input }));
    await extractWith(input);
    await screen.findByText("Night");
    fireEvent.click(action("Template"));
  }

  it("says there is nothing yet when none were saved", async () => {
    await openExtract();
    fireEvent.click(savedButton());
    expect(await screen.findByText(/No saved templates yet/)).toBeInTheDocument();
  });

  it("lists a saved template with its colors, and the opener shows how many there are", async () => {
    await openExtract();
    await extractAndSave();
    await screen.findByText("Saved");
    await waitFor(() => expect(savedButton()).toHaveTextContent("(1)"));

    fireEvent.click(savedButton());
    const open = await screen.findByRole("button", { name: "Open https://acme.test" });
    expect(open).toBeInTheDocument();
    expect(screen.getAllByTestId("template-swatch").map((el) => el.getAttribute("data-hex"))).toEqual(["#0A0B0C", "#3366FF"]);
  });

  it("opens a saved template into the result, where it can go to the sandbox or Swatches", async () => {
    await openExtract();
    await extractAndSave();
    await screen.findByText("Saved");
    // A fresh extraction replaces what is on screen, so opening has to bring the template back.
    setInvokeHandler("extract_brand_palette", () => {
      throw new Error("offline");
    });
    await extractWith("https://other.test");
    await screen.findByText("offline");

    fireEvent.click(savedButton());
    fireEvent.click(await screen.findByRole("button", { name: "Open https://acme.test" }));

    expect(await screen.findByText("Night")).toBeInTheDocument();
    expect(screen.getByText("Chosen from the stylesheet.")).toBeInTheDocument();
    expect(screen.getByText("saved template")).toBeInTheDocument();
    expect(screen.queryByText("offline")).not.toBeInTheDocument();
    expect(urlBox()).toHaveValue("https://acme.test");
    expect(action("Sandbox")).toBeEnabled();
    expect(action("Export")).toBeEnabled();
    // It is already saved, so it cannot be saved again from here.
    expect(action("Saved")).toBeDisabled();
  });

  it("says Already saved when the same template is saved again, and keeps one", async () => {
    await openExtract();
    await extractAndSave();
    await screen.findByText("Saved");
    await waitFor(() => expect(screen.queryByText("Saved")).not.toBeInTheDocument(), { timeout: 3000 });

    fireEvent.click(action("Template"));
    expect(await screen.findByText("Already saved")).toBeInTheDocument();
    expect(await templateRows()).toHaveLength(1);
  });

  it("deletes a template from the list", async () => {
    await openExtract();
    await extractAndSave();
    await screen.findByText("Saved");

    fireEvent.click(savedButton());
    fireEvent.click(await screen.findByRole("button", { name: "Delete template https://acme.test" }));

    expect(await screen.findByText(/No saved templates yet/)).toBeInTheDocument();
    expect(await templateRows()).toHaveLength(0);
  });

  it("goes back to the extraction that was on screen", async () => {
    await openExtract();
    await extractAndSave();
    await screen.findByText("Saved");

    fireEvent.click(savedButton());
    fireEvent.click(await screen.findByRole("button", { name: "Back" }));

    expect(await screen.findByText("Night")).toBeInTheDocument();
    expect(urlBox()).toHaveValue("https://acme.test");
  });

  it("finds the templates again after the app is restarted", async () => {
    await openExtract();
    await extractAndSave();
    await screen.findByText("Saved");
    cleanup();

    await openExtract();
    fireEvent.click(savedButton());
    expect(await screen.findByRole("button", { name: "Open https://acme.test" })).toBeInTheDocument();
  });

  it("shows why the list could not be loaded", async () => {
    await openExtract();
    await db.execute("DROP TABLE templates");
    fireEvent.click(savedButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(/Couldn't load the saved templates/);
  });
});

describe("AI Extract when Ollama is unavailable", () => {
  it("labels a heuristic result and shows why", async () => {
    setInvokeHandler("extract_brand_palette", () => heuristicResult);
    await openExtract();
    await extractWith("Stripe");

    expect(await screen.findByText("Heuristic (Ollama unavailable)")).toBeInTheDocument();
    expect(screen.getByText(/picked by fixed rules, not by the model/)).toBeInTheDocument();
    expect(screen.getByText("web search")).toBeInTheDocument();
    expect(screen.queryByText("AI Rationale")).not.toBeInTheDocument();
    // The colors are still usable, just labeled.
    expect(action("Export")).toBeEnabled();
  });

  it("shows the error and no palette when nothing could be extracted", async () => {
    setInvokeHandler("extract_brand_palette", () => {
      throw "Couldn't extract a palette: Ollama is unavailable (couldn't reach Ollama) and no colors were found in the name you entered.";
    });
    await openExtract();
    await extractWith("Stripe");

    expect(await screen.findByText(/Couldn't extract a palette/)).toBeInTheDocument();
    expect(screen.getByText(/Enter a website URL, brand name, or CSS/)).toBeInTheDocument();
    for (const name of ["Template", "Sandbox", "Export"]) {
      expect(action(name)).toBeDisabled();
    }
    expect(screen.queryByText("#5E6AD2", { exact: false })).not.toBeInTheDocument();
  });

  it("does not keep showing the previous brand after a failed extraction", async () => {
    let first = true;
    setInvokeHandler("extract_brand_palette", () => {
      if (first) {
        first = false;
        return aiResult;
      }
      throw new Error("offline");
    });
    await openExtract();
    await extractWith("https://acme.test");
    await screen.findByText("Night");

    await extractWith("https://other.test");

    expect(await screen.findByText("offline")).toBeInTheDocument();
    expect(screen.queryByText("Night")).not.toBeInTheDocument();
    expect(action("Export")).toBeDisabled();
  });

  it("disables the actions while a new extraction is running", async () => {
    let finish: (value: unknown) => void = () => {};
    let first = true;
    setInvokeHandler("extract_brand_palette", () => {
      if (first) {
        first = false;
        return aiResult;
      }
      return new Promise((resolve) => {
        finish = resolve;
      });
    });
    await openExtract();
    await extractWith("https://acme.test");
    await screen.findByText("Night");

    await extractWith("https://other.test");
    await waitFor(() => expect(screen.queryByText("Night")).not.toBeInTheDocument());
    expect(action("Export")).toBeDisabled();

    await act(async () => finish({ ...aiResult, target: "https://other.test" }));
    expect(await screen.findByText("Night")).toBeInTheDocument();
  });
});

it("discards a late extraction if the user has already edited the input", async () => {
  let finish!: (value: unknown) => void;
  setInvokeHandler("extract_brand_palette", () => new Promise(resolve => { finish = resolve; }));
  await openExtract();
  await extractWith("Acme");
  await waitFor(() => expect(finish).toBeDefined());
  fireEvent.change(urlBox(), { target: { value: "Different" } });
  await act(async () => finish(aiResult));
  expect(screen.queryByText("Night")).toBeNull();
  expect(action("Export")).toBeDisabled();
  expect(action("Template")).toBeDisabled();
});

it("keeps the unsaved palette when visiting another tab", async () => {
  setInvokeHandler("extract_brand_palette", async () => aiResult);
  await openExtract();
  await extractWith(aiResult.target);
  await screen.findByText(aiResult.rationale);
  fireEvent.click(screen.getByRole("tab", { name: "Picker" }));
  await screen.findByText("Save Gradient");
  fireEvent.click(screen.getByRole("tab", { name: "AI Extract" }));
  await screen.findByText("AI Website Brand Extractor");
  expect(urlBox()).toHaveValue(aiResult.target);
  expect(screen.getByText(aiResult.rationale)).toBeInTheDocument();
  expect(action("Sandbox")).toBeEnabled();
});
