import { PLACEHOLDER_DISPLAY_P3, PLACEHOLDER_OKLCH } from "./colorInfo";
import { normalizeToken, type BrandToken } from "./brandTokens";
import { decodeSandbox, type SandboxState } from "./sandbox";

export interface SwatchRecord {
  id?: number;
  hex: string;
  oklch: string;
  displayP3: string;
  isWideGamut: boolean;
  name: string;
  sourceApp?: string;
  bundleId?: string;
  kind: "solid" | "gradient";
  gradientCss?: string;
  createdAt?: string;
}

interface SwatchRow {
  id: number;
  hex: string;
  oklch: string;
  display_p3: string;
  is_wide_gamut: number;
  name: string;
  source_app: string | null;
  bundle_id: string | null;
  kind: "solid" | "gradient";
  gradient_css: string | null;
  created_at: string;
}

export const SQL = {
  listSwatches: `SELECT * FROM swatches ORDER BY id DESC`,
  searchSwatches: `SELECT * FROM swatches
           WHERE lower(name) LIKE $1 OR lower(hex) LIKE $1 OR lower(coalesce(source_app,'')) LIKE $1
           ORDER BY id DESC`,
  // One atomic statement: a color (or gradient) that is already saved is not inserted again, however
  // long ago it was saved and whatever name or source app it came with.
  insertSwatch: `INSERT INTO swatches (hex, oklch, display_p3, is_wide_gamut, name, source_app, bundle_id, kind, gradient_css)
       SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9
       WHERE NOT EXISTS (
         SELECT 1 FROM swatches
         WHERE hex = $1 COLLATE NOCASE AND kind = $8
           AND coalesce(gradient_css, '') = coalesce($9, ''))`,
  swatchSaved: `SELECT 1 AS found FROM swatches WHERE kind = 'solid' AND hex = $1 COLLATE NOCASE LIMIT 1`,
  deleteSwatch: `DELETE FROM swatches WHERE id = $1`,
  // The copies after the first of a color (or gradient), by the same rule insertSwatch applies.
  countDuplicateSwatches: `SELECT count(*) AS n FROM swatches
       WHERE id NOT IN (SELECT min(id) FROM swatches GROUP BY hex COLLATE NOCASE, kind, coalesce(gradient_css, ''))`,
  deleteDuplicateSwatches: `DELETE FROM swatches
       WHERE id NOT IN (SELECT min(id) FROM swatches GROUP BY hex COLLATE NOCASE, kind, coalesce(gradient_css, ''))`,
  upsertSetting: `INSERT INTO app_settings (key, value) VALUES ($1, $2)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  selectSettings: `SELECT key, value FROM app_settings`,
  // The same colors on both sides are one theme, whatever it is called.
  insertTheme: `INSERT INTO component_themes (name, mode, palette_json)
       SELECT $1, 'custom', $2
       WHERE NOT EXISTS (SELECT 1 FROM component_themes WHERE palette_json = $2)`,
  listThemes: `SELECT id, name, palette_json, created_at FROM component_themes ORDER BY id DESC`,
  deleteTheme: `DELETE FROM component_themes WHERE id = $1`,
  // The same title with the same colors is one template; a new extraction with other colors is another.
  insertTemplate: `INSERT INTO templates (title, source_url, tokens_json, rationale)
       SELECT $1, $2, $3, $4
       WHERE NOT EXISTS (SELECT 1 FROM templates WHERE title = $1 AND tokens_json = $3)`,
  listTemplates: `SELECT id, title, source_url, tokens_json, rationale, created_at FROM templates ORDER BY id DESC`,
  deleteTemplate: `DELETE FROM templates WHERE id = $1`,
  placeholderSwatches: `SELECT id, hex FROM swatches WHERE display_p3 = $1 OR oklch = $2 ORDER BY id`,
  // Replaces only the placeholder column(s); a real value in the other column is kept.
  updateSwatchColors: `UPDATE swatches
       SET oklch = CASE WHEN oklch = $4 THEN $1 ELSE oklch END,
           display_p3 = CASE WHEN display_p3 = $5 THEN $2 ELSE display_p3 END
       WHERE id = $3 AND (oklch = $4 OR display_p3 = $5)`,
  countSwatches: `SELECT count(*) AS n FROM swatches`,
  integrityCheck: `PRAGMA integrity_check`,
  backupInto: `VACUUM INTO $1`,
} as const;

// Every function below rejects when the database cannot be opened or a statement fails.
// Callers decide how to tell the user; nothing here pretends a write succeeded.
async function getSqlDb() {
  const { default: Database } = await import("@tauri-apps/plugin-sql");
  return Database.load("sqlite:colormanager.db");
}

export async function listSwatches(query = ""): Promise<SwatchRecord[]> {
  const q = query.trim().toLowerCase();
  const db = await getSqlDb();
  const rows = q
    ? await db.select<SwatchRow[]>(SQL.searchSwatches, [`%${q}%`])
    : await db.select<SwatchRow[]>(SQL.listSwatches, []);
  return rows.map((r) => ({
    id: r.id,
    hex: r.hex,
    oklch: r.oklch,
    displayP3: r.display_p3,
    isWideGamut: Boolean(r.is_wide_gamut),
    name: r.name,
    sourceApp: r.source_app ?? undefined,
    bundleId: r.bundle_id ?? undefined,
    kind: r.kind,
    gradientCss: r.gradient_css ?? undefined,
    createdAt: r.created_at,
  }));
}

/** "duplicate" means the same color was already saved (same hex and kind, and the same gradient for a
 * gradient), whenever that was and whatever its name or source app, so nothing was added. */
export type SaveOutcome = "saved" | "duplicate";

export async function saveSwatch(swatch: SwatchRecord): Promise<SaveOutcome> {
  const db = await getSqlDb();
  const result = await db.execute(SQL.insertSwatch, [
    swatch.hex,
    swatch.oklch,
    swatch.displayP3,
    swatch.isWideGamut ? 1 : 0,
    swatch.name,
    swatch.sourceApp ?? null,
    swatch.bundleId ?? null,
    swatch.kind,
    swatch.gradientCss ?? null,
  ]);
  return result.rowsAffected === 0 ? "duplicate" : "saved";
}

/** Whether the color is saved as a solid swatch; the bookmark on the Picker tab shows this. */
export async function isSwatchSaved(hex: string): Promise<boolean> {
  const db = await getSqlDb();
  const rows = await db.select<Array<{ found: number }>>(SQL.swatchSaved, [hex]);
  return rows.length > 0;
}

export async function deleteSwatch(id: number): Promise<void> {
  const db = await getSqlDb();
  await db.execute(SQL.deleteSwatch, [id]);
}

/** How many saved swatches repeat an earlier one: copies made before duplicates were prevented. */
export async function countDuplicateSwatches(): Promise<number> {
  const db = await getSqlDb();
  const [row] = await db.select<Array<{ n: number }>>(SQL.countDuplicateSwatches, []);
  return row.n;
}

/** Deletes every repeat, keeping the oldest copy of each color; returns how many were deleted. */
export async function removeDuplicateSwatches(): Promise<number> {
  const db = await getSqlDb();
  const result = await db.execute(SQL.deleteDuplicateSwatches, []);
  return result.rowsAffected;
}

export async function saveSetting(key: string, value: string): Promise<void> {
  const db = await getSqlDb();
  await db.execute(SQL.upsertSetting, [key, value]);
}

export async function loadSettings(): Promise<Record<string, string>> {
  const db = await getSqlDb();
  const rows = await db.select<Array<{ key: string; value: string }>>(SQL.selectSettings);
  const out: Record<string, string> = {};
  for (const r of rows) out[r.key] = r.value;
  return out;
}

export async function saveComponentTheme(
  name: string,
  paletteJson: string
): Promise<SaveOutcome> {
  const db = await getSqlDb();
  const result = await db.execute(SQL.insertTheme, [name, paletteJson]);
  return result.rowsAffected === 0 ? "duplicate" : "saved";
}

/** A saved sandbox theme. `state` is null when what was stored cannot be read. */
export interface ThemeRecord {
  id: number;
  name: string;
  state: SandboxState | null;
  createdAt: string;
}

/** The saved sandbox themes, newest first. */
export async function listThemes(): Promise<ThemeRecord[]> {
  const db = await getSqlDb();
  const rows = await db.select<Array<{ id: number; name: string; palette_json: string; created_at: string }>>(
    SQL.listThemes,
    []
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    state: decodeSandbox(r.palette_json),
    createdAt: r.created_at,
  }));
}

export async function deleteTheme(id: number): Promise<void> {
  const db = await getSqlDb();
  await db.execute(SQL.deleteTheme, [id]);
}

export async function saveBrandTemplate(
  title: string,
  sourceUrl: string,
  tokensJson: string,
  rationale: string
): Promise<SaveOutcome> {
  const db = await getSqlDb();
  const result = await db.execute(SQL.insertTemplate, [title, sourceUrl, tokensJson, rationale]);
  return result.rowsAffected === 0 ? "duplicate" : "saved";
}

/** One color of a saved brand template. */
export type TemplateToken = BrandToken;

export interface TemplateRecord {
  id: number;
  title: string;
  sourceUrl?: string;
  tokens: TemplateToken[];
  rationale: string;
  createdAt: string;
}

interface TemplateRow {
  id: number;
  title: string;
  source_url: string | null;
  tokens_json: string;
  rationale: string | null;
  created_at: string;
}

/** The colors stored with a template; anything that is not a name, a role and a hex is left out. */
function decodeTokens(json: string): TemplateToken[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((item) => {
    if (typeof item !== "object" || item === null) return [];
    const { role, name, hex } = item as Record<string, unknown>;
    if (typeof hex !== "string" || !/^#[0-9A-Fa-f]{6}$/.test(hex)) return [];
    return [
      normalizeToken({
        role: typeof role === "string" ? role : "",
        name: typeof name === "string" ? name : "",
        hex: hex.toUpperCase(),
      }),
    ];
  });
}

/** The saved brand templates, newest first. */
export async function listTemplates(): Promise<TemplateRecord[]> {
  const db = await getSqlDb();
  const rows = await db.select<TemplateRow[]>(SQL.listTemplates, []);
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    sourceUrl: r.source_url ?? undefined,
    tokens: decodeTokens(r.tokens_json),
    rationale: r.rationale ?? "",
    createdAt: r.created_at,
  }));
}

export async function deleteTemplate(id: number): Promise<void> {
  const db = await getSqlDb();
  await db.execute(SQL.deleteTemplate, [id]);
}

/** Swatches still holding a stand-in color value from older versions. */
export async function listPlaceholderSwatches(): Promise<Array<{ id: number; hex: string }>> {
  const db = await getSqlDb();
  return db.select<Array<{ id: number; hex: string }>>(SQL.placeholderSwatches, [
    PLACEHOLDER_DISPLAY_P3,
    PLACEHOLDER_OKLCH,
  ]);
}

/** Rewrites a swatch's placeholder color values; returns how many rows changed (0 or 1). */
export async function updateSwatchColors(
  id: number,
  oklchCss: string,
  displayP3Css: string
): Promise<number> {
  const db = await getSqlDb();
  const result = await db.execute(SQL.updateSwatchColors, [
    oklchCss,
    displayP3Css,
    id,
    PLACEHOLDER_OKLCH,
    PLACEHOLDER_DISPLAY_P3,
  ]);
  return result.rowsAffected;
}

export async function countSwatches(): Promise<number> {
  const db = await getSqlDb();
  const [row] = await db.select<Array<{ n: number }>>(SQL.countSwatches, []);
  return row.n;
}

/** SQLite's own consistency check; resolves "ok" for a healthy database. */
export async function integrityCheck(): Promise<string> {
  const db = await getSqlDb();
  const rows = await db.select<Array<Record<string, string>>>(SQL.integrityCheck, []);
  return rows.map((r) => Object.values(r)[0]).join("; ") || "no result";
}

/**
 * Writes a consistent snapshot of the live database to `path` (VACUUM INTO). Unlike copying the
 * file, this includes data still in the write-ahead log, and it refuses to overwrite a file.
 */
export async function backupDatabaseTo(path: string): Promise<void> {
  const db = await getSqlDb();
  await db.execute(SQL.backupInto, [path]);
}
