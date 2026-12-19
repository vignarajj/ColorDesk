import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createTestDatabase,
  fileExists,
  openTestDatabase,
  type TestDatabase,
} from "../test-support/sqlite.mjs";
import { fakeInvoke } from "../test-support/fakeInvoke";
import { repairPlaceholderSwatches, REPAIR_FLAG, type RepairDeps } from "./repair";

const state = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("@tauri-apps/plugin-sql", () => ({
  default: { load: vi.fn(async () => state.db) },
}));

const P3_PLACEHOLDER = "color(display-p3)";
const OKLCH_PLACEHOLDER = "oklch(60% 0.15 200)";

let db: TestDatabase;
let backupPath: string;
let deps: RepairDeps;
let backupCalls: number;

type Row = {
  id: number;
  hex: string;
  oklch: string;
  display_p3: string;
  is_wide_gamut: number;
  name: string;
  source_app: string | null;
  kind: string;
  created_at: string;
};

const rows = () => db.select<Row>("SELECT * FROM swatches ORDER BY id");
const byId = async (id: number) => (await rows()).find((r) => r.id === id)!;

async function insert(hex: string, oklch: string, p3: string, name: string, wide = 0) {
  await db.execute(
    `INSERT INTO swatches (hex, oklch, display_p3, is_wide_gamut, name, source_app)
     VALUES ($1, $2, $3, $4, $5, 'Seed')`,
    [hex, oklch, p3, wide, name]
  );
}

beforeEach(async () => {
  db = createTestDatabase();
  state.db = db;
  await db.execute("PRAGMA journal_mode = WAL"); // the app's database runs in WAL mode
  backupPath = db.path.replace(/colormanager\.db$/, "backup.db");
  backupCalls = 0;
  deps = {
    getBackupPath: async () => {
      backupCalls += 1;
      return backupPath;
    },
    getColorInfoItems: (hexes) => fakeInvoke("color_info_batch", { hexes }) as never,
  };

  // Shapes seen in real databases: picks saved with only the P3 placeholder, imports and exports
  // saved with both, a healthy row, a wide-gamut pick, and a row whose hex is not a color.
  await insert("#0BBBA3", "oklch(71% 0.13 179)", P3_PLACEHOLDER, "Picked A"); // 1
  await insert("#FF7184", "oklch(72% 0.17 15)", P3_PLACEHOLDER, "Picked B"); // 2
  await insert("#06B6D4", OKLCH_PLACEHOLDER, P3_PLACEHOLDER, "Imported"); // 3
  await insert("#FF0000", "oklch(63% 0.26 29)", "color(display-p3 0.9175 0.2003 0.1386)", "Healthy", 1); // 4
  await insert("#EF93CA", "oklch(77% 0.13 344)", P3_PLACEHOLDER, "Wide pick", 1); // 5
  await insert("not-a-color", OKLCH_PLACEHOLDER, P3_PLACEHOLDER, "Broken"); // 6
  await db.execute(
    "INSERT INTO templates (title, source_url, tokens_json, rationale) VALUES ('T', 'u', '[]', 'r')"
  );
  await db.execute("INSERT INTO app_settings (key, value) VALUES ('theme', 'dark')");
});

afterEach(() => {
  db.close();
});

describe("repairPlaceholderSwatches", () => {
  it("replaces only the placeholder values and leaves every other column alone", async () => {
    const before = await rows();
    const result = await repairPlaceholderSwatches({ deps });

    expect(result.status).toBe("repaired");
    // Five rows hold a placeholder; four can be converted, the unparseable one is skipped.
    expect(result.found).toBe(5);
    expect(result.repaired).toBe(4);
    expect(result.skipped).toHaveLength(1);

    const after = await rows();
    expect(after).toHaveLength(before.length);
    // Real OKLCH kept; only the P3 placeholder replaced.
    expect(await byId(1)).toMatchObject({
      oklch: "oklch(71% 0.13 179)",
      display_p3: "color(display-p3 for #0BBBA3)",
    });
    expect(await byId(2)).toMatchObject({
      oklch: "oklch(72% 0.17 15)",
      display_p3: "color(display-p3 for #FF7184)",
    });
    // Both placeholders replaced.
    expect(await byId(3)).toMatchObject({
      oklch: "oklch(for #06B6D4)",
      display_p3: "color(display-p3 for #06B6D4)",
    });
    // A healthy row is untouched.
    expect(await byId(4)).toEqual(before[3]);
    // The wide-gamut flag survives the repair.
    expect(await byId(5)).toMatchObject({ is_wide_gamut: 1, display_p3: "color(display-p3 for #EF93CA)" });
    // Nothing but the two color columns changed on repaired rows.
    for (const id of [1, 2, 3, 5]) {
      const { oklch: _o, display_p3: _p, ...rest } = await byId(id);
      const { oklch: _o2, display_p3: _p2, ...restBefore } = before.find((r) => r.id === id)!;
      expect(rest).toEqual(restBefore);
    }
  });

  it("reports a row it cannot convert, leaves it unchanged, and still repairs the others", async () => {
    const result = await repairPlaceholderSwatches({ deps });

    expect(result.skipped).toEqual([
      { id: 6, hex: "not-a-color", reason: expect.stringContaining("Invalid hex color") },
    ]);
    expect(await byId(6)).toMatchObject({ oklch: OKLCH_PLACEHOLDER, display_p3: P3_PLACEHOLDER });
    expect((await byId(1)).display_p3).not.toBe(P3_PLACEHOLDER);
  });

  it("leaves other tables untouched apart from recording that it ran", async () => {
    await repairPlaceholderSwatches({ deps });
    expect(await db.select("SELECT title FROM templates")).toEqual([{ title: "T" }]);
    expect(await db.select("SELECT key, value FROM app_settings ORDER BY key")).toEqual([
      { key: REPAIR_FLAG, value: "done" },
      { key: "theme", value: "dark" },
    ]);
  });

  it("takes a consistent backup before changing anything", async () => {
    const before = await rows();
    await repairPlaceholderSwatches({ deps });

    expect(backupCalls).toBe(1);
    expect(fileExists(backupPath)).toBe(true);
    const backup = openTestDatabase(backupPath);
    expect(await backup.select("PRAGMA integrity_check")).toEqual([{ integrity_check: "ok" }]);
    // The backup holds the ORIGINAL values, placeholders included.
    expect(await backup.select("SELECT * FROM swatches ORDER BY id")).toEqual(before);
  });

  it("is safe to run again: nothing more to repair, no second backup", async () => {
    await repairPlaceholderSwatches({ deps });
    const afterFirst = await rows();

    const second = await repairPlaceholderSwatches({ deps });
    expect(second.status).toBe("already-done");
    expect(await rows()).toEqual(afterFirst);
    expect(backupCalls).toBe(1);

    // Even without the recorded flag, the only rows left are the unrepairable one.
    await db.execute("DELETE FROM app_settings WHERE key = $1", [REPAIR_FLAG]);
    await db.execute("DELETE FROM swatches WHERE id = 6");
    const third = await repairPlaceholderSwatches({ deps });
    expect(third.status).toBe("nothing-to-repair");
    expect(await rows()).toEqual(afterFirst.filter((r) => r.id !== 6));
    expect(backupCalls).toBe(1);
  });

  it("a dry run reports the plan and writes nothing", async () => {
    const before = await rows();
    const result = await repairPlaceholderSwatches({ deps, dryRun: true });

    expect(result.status).toBe("dry-run");
    expect(result.planned.map((p) => p.id)).toEqual([1, 2, 3, 5]);
    expect(result.planned[0]).toMatchObject({ hex: "#0BBBA3", displayP3Css: "color(display-p3 for #0BBBA3)" });
    expect(result.repaired).toBe(0);
    expect(await rows()).toEqual(before);
    expect(backupCalls).toBe(0);
    expect(await db.select("SELECT key FROM app_settings")).toEqual([{ key: "theme" }]);
  });

  it("does nothing when a healthy database has no placeholders", async () => {
    await db.execute("DELETE FROM swatches WHERE id IN (1, 2, 3, 5, 6)");
    const result = await repairPlaceholderSwatches({ deps });
    expect(result.status).toBe("nothing-to-repair");
    expect(backupCalls).toBe(0);
  });

  it("two concurrent runs share one repair and one backup", async () => {
    const [a, b] = await Promise.all([
      repairPlaceholderSwatches({ deps }),
      repairPlaceholderSwatches({ deps }),
    ]);
    expect(a).toBe(b);
    expect(backupCalls).toBe(1);
    expect((await byId(1)).display_p3).toBe("color(display-p3 for #0BBBA3)");
  });
});

describe("repairPlaceholderSwatches refuses to proceed when it cannot be safe", () => {
  async function expectUntouched(before: Row[]) {
    expect(await rows()).toEqual(before);
    expect(await db.select("SELECT key FROM app_settings")).toEqual([{ key: "theme" }]);
  }

  it("changes nothing if the backup cannot be written", async () => {
    const before = await rows();
    deps.getBackupPath = async () => db.path.replace(/colormanager\.db$/, "no-such-dir/backup.db");
    await expect(repairPlaceholderSwatches({ deps })).rejects.toThrow();
    await expectUntouched(before);
  });

  it("changes nothing if a backup already exists at the path, and never overwrites it", async () => {
    const before = await rows();
    await db.execute("VACUUM INTO $1", [backupPath]);
    await db.execute("DELETE FROM swatches WHERE id = 4"); // make the live data differ from that file
    const live = await rows();

    await expect(repairPlaceholderSwatches({ deps })).rejects.toThrow(/already exists/);
    expect(await rows()).toEqual(live);
    expect((await openTestDatabase(backupPath).select("SELECT id FROM swatches")).length).toBe(before.length);
  });

  it("changes nothing if the integrity check fails before the repair", async () => {
    const before = await rows();
    state.db = {
      select: (sql: string, params?: unknown[]) =>
        /integrity_check/i.test(sql)
          ? Promise.resolve([{ integrity_check: "row 3 missing from index idx_swatches_hex" }])
          : db.select(sql, params),
      execute: db.execute,
    };

    await expect(repairPlaceholderSwatches({ deps })).rejects.toThrow(/integrity/i);
    await expectUntouched(before);
    expect(backupCalls).toBe(0);
  });

  it("does not run when it has already completed once", async () => {
    await db.execute("INSERT INTO app_settings (key, value) VALUES ($1, 'done')", [REPAIR_FLAG]);
    const before = await rows();
    const result = await repairPlaceholderSwatches({ deps });
    expect(result.status).toBe("already-done");
    expect(await rows()).toEqual(before);
  });

  it("stops and names the backup if a row count changes during the repair", async () => {
    // Simulate something deleting a row between the backup and the final check.
    let updates = 0;
    state.db = {
      select: db.select,
      execute: async (sql: string, params?: unknown[]) => {
        const result = await db.execute(sql, params);
        if (/^\s*UPDATE swatches/i.test(sql) && (updates += 1) === 1) {
          await db.execute("DELETE FROM swatches WHERE id = 4");
        }
        return result;
      },
    };
    await expect(repairPlaceholderSwatches({ deps })).rejects.toThrow(/row count.*backup\.db/s);
    expect(await db.select("SELECT key FROM app_settings")).toEqual([{ key: "theme" }]);
  });
});
