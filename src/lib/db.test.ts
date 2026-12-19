import { exportTokens, parseImportedTokens } from "./tokens";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDatabase, type TestDatabase } from "../test-support/sqlite.mjs";
import {
  countDuplicateSwatches,
  deleteSwatch,
  removeDuplicateSwatches,
  deleteTemplate,
  deleteTheme,
  listThemes,
  listTemplates,
  isSwatchSaved,
  listSwatches,
  loadSettings,
  saveBrandTemplate,
  saveComponentTheme,
  saveSetting,
  saveSwatch,
  type SwatchRecord,
} from "./db";

const state = vi.hoisted(() => ({
  db: null as unknown,
  loadError: null as unknown,
}));

vi.mock("@tauri-apps/plugin-sql", () => ({
  default: {
    load: vi.fn(async () => {
      if (state.loadError) throw state.loadError;
      return state.db;
    }),
  },
}));

function swatch(overrides: Partial<SwatchRecord> = {}): SwatchRecord {
  return {
    hex: "#00A389",
    oklch: "oklch(64% 0.12 180)",
    displayP3: "color(display-p3 0 0.63 0.54)",
    isWideGamut: false,
    name: "Persian Green",
    kind: "solid",
    ...overrides,
  };
}

let db: TestDatabase;

beforeEach(() => {
  db = createTestDatabase();
  state.db = db;
  state.loadError = null;
});

afterEach(() => {
  db.close();
});

describe("db.ts against real SQLite", () => {
  it("round-trips a swatch with every field", async () => {
    await saveSwatch(
      swatch({
        isWideGamut: true,
        sourceApp: "Arc",
        bundleId: "company.thebrowser.Browser",
        kind: "gradient",
        gradientCss: "linear-gradient(90deg, #000000 0%, #FFFFFF 100%)",
      })
    );
    const [row] = await listSwatches();
    expect(row).toMatchObject({
      hex: "#00A389",
      oklch: "oklch(64% 0.12 180)",
      displayP3: "color(display-p3 0 0.63 0.54)",
      isWideGamut: true,
      name: "Persian Green",
      sourceApp: "Arc",
      bundleId: "company.thebrowser.Browser",
      kind: "gradient",
      gradientCss: "linear-gradient(90deg, #000000 0%, #FFFFFF 100%)",
    });
    expect(row.id).toBeTypeOf("number");
    expect(row.createdAt).toBeTypeOf("string");
  });

  it("maps absent optional fields to undefined and booleans from integers", async () => {
    await saveSwatch(swatch());
    const [row] = await listSwatches();
    expect(row.sourceApp).toBeUndefined();
    expect(row.bundleId).toBeUndefined();
    expect(row.gradientCss).toBeUndefined();
    expect(row.isWideGamut).toBe(false);
  });

  it("lists newest first and includes older rows in exports and searches", async () => {
    await saveSwatch(swatch({ name: "first", hex: "#111111" }));
    await saveSwatch(swatch({ name: "second", hex: "#222222" }));
    expect((await listSwatches()).map((s) => s.name)).toEqual(["second", "first"]);

    await db.execute(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 105)
       INSERT INTO swatches (hex, oklch, display_p3, name) SELECT '#000000', 'o', 'p', 'bulk' || i FROM n`
    );
    expect(await listSwatches()).toHaveLength(107);
    expect(await listSwatches("bulk")).toHaveLength(105);
  });

  it("searches name, hex and source app case-insensitively", async () => {
    await saveSwatch(swatch({ name: "Persian Green", hex: "#00A389", sourceApp: "Figma" }));
    await saveSwatch(swatch({ name: "Scarlet Red", hex: "#DC2626", sourceApp: "VS Code" }));

    expect((await listSwatches("PERSIAN")).map((s) => s.name)).toEqual(["Persian Green"]);
    expect((await listSwatches("dc2626")).map((s) => s.name)).toEqual(["Scarlet Red"]);
    expect((await listSwatches("vs c")).map((s) => s.name)).toEqual(["Scarlet Red"]);
    expect(await listSwatches("no-such-color")).toEqual([]);
  });

  it("stores quotes, newlines and SQL text as data without touching the schema", async () => {
    const nasty = "O'Brien \"quoted\"\nsecond line \\ '; DROP TABLE swatches; -- 日本";
    await saveSwatch(swatch({ name: nasty }));
    const [row] = await listSwatches();
    expect(row.name).toBe(nasty);
    expect(await db.select("SELECT count(*) AS n FROM swatches")).toEqual([{ n: 1 }]);
  });

  it("deletes only the requested swatch", async () => {
    await saveSwatch(swatch({ name: "keep", hex: "#111111" }));
    await saveSwatch(swatch({ name: "remove", hex: "#222222" }));
    const rows = await listSwatches();
    const target = rows.find((s) => s.name === "remove")!;
    await deleteSwatch(target.id!);
    expect((await listSwatches()).map((s) => s.name)).toEqual(["keep"]);
  });

  it("upserts settings so a key holds only its latest value", async () => {
    await saveSetting("theme", "light");
    await saveSetting("theme", "dark");
    await saveSetting("ollamaHost", "http://localhost:11434");
    expect(await loadSettings()).toEqual({
      theme: "dark",
      ollamaHost: "http://localhost:11434",
    });
    expect(await db.select("SELECT count(*) AS n FROM app_settings")).toEqual([{ n: 2 }]);
  });

  it("persists component themes and brand templates", async () => {
    await saveComponentTheme("Theme A", JSON.stringify({ surface: "#FFFFFF" }));
    await saveBrandTemplate("Linear", "https://linear.app", JSON.stringify([{ hex: "#5E6AD2" }]), "why\nbecause");

    expect(await db.select("SELECT name, mode, palette_json, apca_lc FROM component_themes")).toEqual([
      { name: "Theme A", mode: "custom", palette_json: '{"surface":"#FFFFFF"}', apca_lc: 0 },
    ]);
    expect(await db.select("SELECT title, source_url, tokens_json, rationale FROM templates")).toEqual([
      {
        title: "Linear",
        source_url: "https://linear.app",
        tokens_json: '[{"hex":"#5E6AD2"}]',
        rationale: "why\nbecause",
      },
    ]);
  });
});

describe("saving the same swatch twice", () => {
  const count = async () => (await db.select<{ n: number }>("SELECT count(*) AS n FROM swatches"))[0].n;

  it("saves the first and skips an identical one", async () => {
    expect(await saveSwatch(swatch({ sourceApp: "Figma" }))).toBe("saved");
    expect(await saveSwatch(swatch({ sourceApp: "Figma" }))).toBe("duplicate");
    expect(await count()).toBe(1);
  });

  it("treats a different hex, kind or gradient as a different swatch", async () => {
    await saveSwatch(swatch({ sourceApp: "Figma" }));
    const different = [
      swatch({ sourceApp: "Figma", hex: "#00A38A" }),
      swatch({ sourceApp: "Figma", kind: "gradient", gradientCss: "linear-gradient(90deg, #000 0%, #FFF 100%)" }),
    ];
    for (const s of different) expect(await saveSwatch(s)).toBe("saved");
    expect(await saveSwatch(different[1])).toBe("duplicate");
    expect(await saveSwatch(swatch({ sourceApp: "Figma", kind: "gradient", gradientCss: "linear-gradient(45deg, #000 0%, #FFF 100%)" }))).toBe("saved");
    expect(await count()).toBe(4);
  });

  it("does not care which name or source app the same color comes with", async () => {
    await saveSwatch(swatch({ sourceApp: "Figma" }));
    expect(await saveSwatch(swatch({ sourceApp: "Arc" }))).toBe("duplicate");
    expect(await saveSwatch(swatch({ name: "Other name" }))).toBe("duplicate");
    expect(await count()).toBe(1);
  });

  it("does not care about the letter case of the hex", async () => {
    await saveSwatch(swatch({ hex: "#AABBCC" }));
    expect(await saveSwatch(swatch({ hex: "#aabbcc" }))).toBe("duplicate");
    expect(await count()).toBe(1);
  });

  it("treats a missing source app as one value", async () => {
    expect(await saveSwatch(swatch())).toBe("saved");
    expect(await saveSwatch(swatch())).toBe("duplicate");
  });

  it("skips a color saved long ago, not only one saved a moment ago", async () => {
    for (const age of ["-50 seconds", "-61 seconds", "-3 days", "-400 days"]) {
      await db.execute("DELETE FROM swatches");
      await db.execute(
        `INSERT INTO swatches (hex, oklch, display_p3, name, source_app, created_at)
         VALUES ('#00A389', 'o', 'p', 'Persian Green', 'Figma', datetime('now', '${age}'))`
      );
      expect(await saveSwatch(swatch({ sourceApp: "Figma" })), age).toBe("duplicate");
      expect(await count(), age).toBe(1);
    }
  });

  it("still saves everything in a batch of identically named tokens that differ in color", async () => {
    for (const hex of ["#111111", "#222222", "#333333"]) {
      expect(await saveSwatch(swatch({ hex, name: "token", sourceApp: "Imported" }))).toBe("saved");
    }
    expect(await count()).toBe(3);
  });
});

describe("db.ts reports failures instead of hiding them", () => {
  const operations: Array<[string, () => Promise<unknown>]> = [
    ["listSwatches", () => listSwatches()],
    ["listSwatches (search)", () => listSwatches("anything")],
    ["saveSwatch", () => saveSwatch(swatch())],
    ["deleteSwatch", () => deleteSwatch(1)],
    ["saveSetting", () => saveSetting("theme", "dark")],
    ["loadSettings", () => loadSettings()],
    ["saveComponentTheme", () => saveComponentTheme("t", "{}")],
    ["saveBrandTemplate", () => saveBrandTemplate("t", "u", "[]", "r")],
    ["countDuplicateSwatches", () => countDuplicateSwatches()],
    ["removeDuplicateSwatches", () => removeDuplicateSwatches()],
    ["listTemplates", () => listTemplates()],
    ["listThemes", () => listThemes()],
    ["deleteTheme", () => deleteTheme(1)],
    ["deleteTemplate", () => deleteTemplate(1)],
  ];

  it.each(operations)("%s rejects when the database cannot be opened", async (_name, op) => {
    state.loadError = new Error("unable to open database file");
    await expect(op()).rejects.toThrow("unable to open database file");
  });

  it("does not substitute demo swatches when the database is unavailable", async () => {
    state.loadError = "database is locked";
    await expect(listSwatches()).rejects.toBe("database is locked");
  });

  it("rejects when a statement fails against a broken schema", async () => {
    await db.execute("DROP TABLE swatches");
    await expect(saveSwatch(swatch())).rejects.toThrow(/no such table/);
    await expect(listSwatches()).rejects.toThrow(/no such table/);
    await expect(deleteSwatch(1)).rejects.toThrow(/no such table/);
  });
});

describe("isSwatchSaved", () => {
  it("is false before anything is saved and true after the color is saved", async () => {
    expect(await isSwatchSaved("#00A389")).toBe(false);
    await saveSwatch(swatch());
    expect(await isSwatchSaved("#00A389")).toBe(true);
  });

  it("ignores letter case and other colors", async () => {
    await saveSwatch(swatch({ hex: "#AABBCC" }));
    expect(await isSwatchSaved("#aabbcc")).toBe(true);
    expect(await isSwatchSaved("#AABBCD")).toBe(false);
  });

  it("is about solid swatches, so a gradient that starts with the color does not count", async () => {
    await saveSwatch(swatch({ kind: "gradient", gradientCss: "linear-gradient(90deg, #00A389 0%, #FFF 100%)" }));
    expect(await isSwatchSaved("#00A389")).toBe(false);
  });

  it("is false again after the swatch is deleted", async () => {
    await saveSwatch(swatch());
    const [row] = await db.select<{ id: number }>("SELECT id FROM swatches");
    await deleteSwatch(row.id);
    expect(await isSwatchSaved("#00A389")).toBe(false);
  });
});

describe("saved brand templates", () => {
  const tokens = [
    { role: "Surface", name: "Night", hex: "#0A0B0C" },
    { role: "Primary", name: "Ink", hex: "#3366FF" },
  ];
  const save = (title: string, list = tokens, rationale = "why") =>
    saveBrandTemplate(title, `https://${title}.test`, JSON.stringify(list), rationale);

  it("reads back what was saved, newest first, with the colors decoded", async () => {
    await save("first");
    await save("second", [tokens[1]], "other");

    const found = await listTemplates();
    expect(found.map((t) => t.title)).toEqual(["second", "first"]);
    expect(found[1]).toMatchObject({
      title: "first",
      sourceUrl: "https://first.test",
      tokens,
      rationale: "why",
    });
    expect(found[1].id).toBeGreaterThan(0);
    expect(found[1].createdAt).toMatch(/^\d{4}-\d{2}-\d{2}/);
  });

  it("keeps the same template once, and a re-extraction with other colors as another", async () => {
    expect(await save("site")).toBe("saved");
    expect(await save("site")).toBe("duplicate");
    expect(await save("site", [tokens[0]])).toBe("saved");
    expect(await listTemplates()).toHaveLength(2);
  });

  it("deletes one template and leaves the others", async () => {
    await save("a");
    await save("b");
    const [newest] = await listTemplates();
    await deleteTemplate(newest.id);
    expect((await listTemplates()).map((t) => t.title)).toEqual(["a"]);
  });

  it("lists a template whose stored colors are damaged, with no colors, instead of failing", async () => {
    await db.execute(
      "INSERT INTO templates (title, source_url, tokens_json, rationale) VALUES ('bad', NULL, 'not json', NULL)"
    );
    await db.execute(
      `INSERT INTO templates (title, source_url, tokens_json, rationale)
       VALUES ('mixed', NULL, '[{"role":"Surface","name":"Night","hex":"#0A0B0C"},{"hex":"nope"},7]', NULL)`
    );
    const found = await listTemplates();
    expect(found.find((t) => t.title === "bad")).toMatchObject({ tokens: [], sourceUrl: undefined, rationale: "" });
    expect(found.find((t) => t.title === "mixed")?.tokens).toEqual([tokens[0]]);
  });
});

describe("saved sandbox themes", () => {
  const lightPalette = {
    surface: "#F1F5F9",
    card: "#FFFFFF",
    text: "#0F172A",
    primary: "#4353FF",
    secondary: "#00A389",
    accent: "#FF6B57",
  };
  const stored = { light: lightPalette, dark: { ...lightPalette, surface: "#0B0D12", card: "#141821", text: "#F8FAFC" }, mode: "dark" };
  const save = (name: string, value: unknown = stored) => saveComponentTheme(name, JSON.stringify(value));

  it("reads back what was saved, newest first, with both sides decoded", async () => {
    await save("first");
    await save("second", { ...stored, mode: "light" });

    const found = await listThemes();
    expect(found.map((t) => t.name)).toEqual(["second", "first"]);
    expect(found[1].state).toEqual(stored);
    expect(found[1].id).toBeGreaterThan(0);
    expect(found[1].createdAt).toMatch(/^\d{4}-\d{2}-\d{2}/);
  });

  it("keeps the same theme once, whatever it is called", async () => {
    expect(await save("a")).toBe("saved");
    expect(await save("b")).toBe("duplicate");
    expect(await save("c", { ...stored, mode: "light" })).toBe("saved");
    expect(await listThemes()).toHaveLength(2);
  });

  it("lists a theme saved as one palette by older versions, as a light and a dark side", async () => {
    await save("old", lightPalette);
    const [theme] = await listThemes();
    expect(theme.state?.light).toEqual(lightPalette);
    expect(theme.state?.mode).toBe("light");
  });

  it("lists a damaged theme without a state instead of failing", async () => {
    await db.execute("INSERT INTO component_themes (name, palette_json) VALUES ('bad', 'not json')");
    expect(await listThemes()).toMatchObject([{ name: "bad", state: null }]);
  });

  it("deletes one theme and leaves the others", async () => {
    await save("a");
    await save("b", { ...stored, mode: "light" });
    const [newest] = await listThemes();
    await deleteTheme(newest.id);
    expect((await listThemes()).map((t) => t.name)).toEqual(["a"]);
  });
});

describe("removing swatches that were saved twice before duplicates were prevented", () => {
  // Raw inserts: saveSwatch refuses to create these, which is the point of the cleanup.
  const insert = (hex: string, name: string, kind = "solid", css: string | null = null) =>
    db.execute(
      "INSERT INTO swatches (hex, oklch, display_p3, name, kind, gradient_css) VALUES ($1, 'o', 'p', $2, $3, $4)",
      [hex, name, kind, css]
    );
  const names = async () => (await db.select<{ name: string }>("SELECT name FROM swatches ORDER BY id")).map((r) => r.name);

  it("counts only the extra copies, ignoring the case of the hex", async () => {
    await insert("#FA890F", "first");
    await insert("#fa890f", "second");
    await insert("#FA890F", "third");
    await insert("#E98720", "other");
    expect(await countDuplicateSwatches()).toBe(2);
  });

  it("keeps the oldest copy of each color and says how many it removed", async () => {
    await insert("#FA890F", "first");
    await insert("#E98720", "other");
    await insert("#fa890f", "second");
    await insert("#FA890F", "third");

    expect(await removeDuplicateSwatches()).toBe(2);
    expect(await names()).toEqual(["first", "other"]);
    expect(await countDuplicateSwatches()).toBe(0);
    expect(await removeDuplicateSwatches()).toBe(0);
  });

  it("does not treat a gradient as a copy of a solid, or two different gradients as copies", async () => {
    await insert("#000000", "solid");
    await insert("#000000", "gradient a", "gradient", "linear-gradient(90deg, #000 0%, #FFF 100%)");
    await insert("#000000", "gradient b", "gradient", "linear-gradient(45deg, #000 0%, #FFF 100%)");
    await insert("#000000", "gradient a again", "gradient", "linear-gradient(90deg, #000 0%, #FFF 100%)");

    expect(await countDuplicateSwatches()).toBe(1);
    await removeDuplicateSwatches();
    expect(await names()).toEqual(["solid", "gradient a", "gradient b"]);
  });

  it("does nothing to a history with no copies", async () => {
    await insert("#111111", "a");
    await insert("#222222", "b");
    expect(await removeDuplicateSwatches()).toBe(0);
    expect(await names()).toEqual(["a", "b"]);
  });
});

describe("saved history past 100 entries", () => {
  it("keeps old themes and templates available in descending order", async () => {
    const sequence = "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<102)";
    await db.execute(`${sequence} INSERT INTO component_themes(name, palette_json)
      SELECT 'theme-' || i, '{}' FROM n`);
    await db.execute(`${sequence} INSERT INTO templates(title, tokens_json)
      SELECT 'template-' || i, '[]' FROM n`);
    const themes = await listThemes();
    const templates = await listTemplates();
    expect(themes).toHaveLength(102);
    expect(templates).toHaveLength(102);
    expect(themes[101].name).toBe("theme-1");
    expect(templates[101].title).toBe("template-1");
  });
});

it("exports all 10,000 saved colors across the five code formats", async () => {
  await db.execute(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<10000)
    INSERT INTO swatches(hex,oklch,display_p3,name)
    SELECT printf('#%06X',i),'o','p','Color '||i FROM n`);
  const colors = await listSwatches();
  expect(colors).toHaveLength(10000);
  for (const format of ["css", "tailwind-v4", "w3c-json"] as const) {
    const parsed = parseImportedTokens(exportTokens(colors, format));
    expect(parsed.map(t => t.hex)).toEqual(colors.map(c => c.hex));
  }
  expect(exportTokens(colors, "swiftui").match(/static let /g)).toHaveLength(10000);
  expect(exportTokens(colors, "flutter").match(/static const Color /g)).toHaveLength(10000);
});
