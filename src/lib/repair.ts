import { getColorInfoItems, type ColorInfoItem } from "./colorInfo";
import {
  backupDatabaseTo,
  countSwatches,
  integrityCheck,
  listPlaceholderSwatches,
  loadSettings,
  saveSetting,
  updateSwatchColors,
} from "./db";

/** Recorded in app_settings once the repair has run, so later launches skip it. */
export const REPAIR_FLAG = "repair_placeholder_colors_v1";

export interface RepairDeps {
  /** Absolute path for the pre-repair backup; must not exist yet. */
  getBackupPath: () => Promise<string>;
  getColorInfoItems: (hexes: string[]) => Promise<ColorInfoItem[]>;
}

export interface PlannedUpdate {
  id: number;
  hex: string;
  oklchCss: string;
  displayP3Css: string;
}

export interface RepairResult {
  status: "already-done" | "nothing-to-repair" | "dry-run" | "repaired";
  /** Rows that held a placeholder value. */
  found: number;
  /** Rows actually rewritten. */
  repaired: number;
  /** Rows left unchanged because their hex could not be converted. */
  skipped: Array<{ id: number; hex: string; reason: string }>;
  planned: PlannedUpdate[];
  backupPath?: string;
}

async function defaultBackupPath(): Promise<string> {
  const { appConfigDir, join } = await import("@tauri-apps/api/path");
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  return join(await appConfigDir(), `colormanager.db.bak-${stamp}`);
}

const defaultDeps: RepairDeps = {
  getBackupPath: defaultBackupPath,
  getColorInfoItems,
};

let inFlight: Promise<RepairResult> | null = null;

/**
 * Older versions saved stand-in strings instead of a swatch's real Display-P3 (and, for imports
 * and exports, OKLCH) value. This recomputes those values from the swatch's hex.
 *
 * Only the placeholder columns are replaced. A wide-gamut pick keeps its flag, but its original
 * Display-P3 value cannot be recovered from the clamped hex, so the repaired value is the sRGB
 * color expressed in Display-P3. The repair takes a backup first, checks database integrity
 * before and after, is safe to run repeatedly, and with `dryRun` only reports what it would do.
 */
export function repairPlaceholderSwatches(
  options: { dryRun?: boolean; deps?: Partial<RepairDeps> } = {}
): Promise<RepairResult> {
  if (inFlight) return inFlight;
  const run = performRepair(options.dryRun ?? false, { ...defaultDeps, ...options.deps }).finally(
    () => {
      inFlight = null;
    }
  );
  inFlight = run;
  return run;
}

async function performRepair(dryRun: boolean, deps: RepairDeps): Promise<RepairResult> {
  const empty = (status: RepairResult["status"]): RepairResult => ({
    status,
    found: 0,
    repaired: 0,
    skipped: [],
    planned: [],
  });

  if (!dryRun && (await loadSettings())[REPAIR_FLAG] === "done") return empty("already-done");

  const placeholders = await listPlaceholderSwatches();
  if (placeholders.length === 0) return empty("nothing-to-repair");

  const uniqueHexes = [...new Set(placeholders.map((row) => row.hex))];
  const converted = new Map<string, ColorInfoItem>();
  for (const item of await deps.getColorInfoItems(uniqueHexes)) converted.set(item.hex, item);

  const planned: PlannedUpdate[] = [];
  const skipped: RepairResult["skipped"] = [];
  for (const row of placeholders) {
    const item = converted.get(row.hex);
    if (item?.info) {
      planned.push({
        id: row.id,
        hex: row.hex,
        oklchCss: item.info.oklchCss,
        displayP3Css: item.info.displayP3Css,
      });
    } else {
      skipped.push({ id: row.id, hex: row.hex, reason: item?.error ?? "No color values returned" });
    }
  }

  const result: RepairResult = {
    status: dryRun ? "dry-run" : "repaired",
    found: placeholders.length,
    repaired: 0,
    skipped,
    planned,
  };
  if (dryRun) return result;

  const integrityBefore = await integrityCheck();
  if (integrityBefore !== "ok") {
    throw new Error(`Database integrity check failed, so nothing was changed: ${integrityBefore}`);
  }
  const countBefore = await countSwatches();

  if (planned.length > 0) {
    const backupPath = await deps.getBackupPath();
    await backupDatabaseTo(backupPath);
    result.backupPath = backupPath;

    for (const update of planned) {
      result.repaired += await updateSwatchColors(update.id, update.oklchCss, update.displayP3Css);
    }

    const problem = await verifyAfterRepair(countBefore, skipped.map((s) => s.id));
    if (problem) {
      throw new Error(`${problem}. A backup of the original is at ${backupPath}`);
    }
  }

  await saveSetting(REPAIR_FLAG, "done");
  return result;
}

async function verifyAfterRepair(countBefore: number, skippedIds: number[]): Promise<string | null> {
  const integrityAfter = await integrityCheck();
  if (integrityAfter !== "ok") return `Database integrity check failed after the repair: ${integrityAfter}`;
  const countAfter = await countSwatches();
  if (countAfter !== countBefore) {
    return `Swatch row count changed during the repair (${countBefore} before, ${countAfter} after)`;
  }
  const leftover = (await listPlaceholderSwatches()).filter((row) => !skippedIds.includes(row.id));
  if (leftover.length > 0) return `${leftover.length} swatch(es) still hold placeholder values`;
  return null;
}
