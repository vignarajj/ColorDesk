// Test-only SQLite backed by the system sqlite3 binary, applying the same schema.sql the app
// migrates with. It stands in for @tauri-apps/plugin-sql so tests run the real SQL statements.
// macOS ships /usr/bin/sqlite3; this app only targets macOS.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SQLITE_BIN = "/usr/bin/sqlite3";
const SCHEMA_SQL = readFileSync(
  join(import.meta.dirname, "../../src-tauri/src/db/schema.sql"),
  "utf8"
);

function literal(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "boolean") return value ? "1" : "0";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error(`Cannot bind non-finite number ${value}`);
    return String(value);
  }
  return `'${String(value).replaceAll("'", "''")}'`;
}

// plugin-sql binds $1, $2, ... positionally; inline them as SQL literals.
function bind(sql, params) {
  return sql.replace(/\$(\d+)/g, (_, n) => {
    const index = Number(n) - 1;
    if (index >= params.length) throw new Error(`Missing bind value for $${n}`);
    return literal(params[index]);
  });
}

function run(path, script) {
  const result = spawnSync(SQLITE_BIN, ["-bail", "-json", path], {
    input: script,
    maxBuffer: 16 * 1024 * 1024, // Large history tests return several MiB of JSON.
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error((result.stderr || `sqlite3 exited with status ${result.status}`).trim());
  }
  const out = result.stdout.trim();
  if (!out) return [];
  // A script can print several result sets (for example a PRAGMA row, then the final SELECT);
  // JSON strings never contain a raw newline, so the last "\n[" starts the last array.
  const lastStart = out.lastIndexOf("\n[");
  return JSON.parse(lastStart === -1 ? out : out.slice(lastStart + 1));
}

function wrap(path, close) {
  return {
    path,
    async select(sql, params = []) {
      return run(path, `${bind(sql, params)};`);
    },
    async execute(sql, params = []) {
      const [info] = run(
        path,
        `${bind(sql, params)};\nSELECT changes() AS rowsAffected, last_insert_rowid() AS lastInsertId;`
      );
      return { rowsAffected: info.rowsAffected, lastInsertId: info.lastInsertId };
    },
    close,
  };
}

export function createTestDatabase() {
  const dir = mkdtempSync(join(tmpdir(), "colordesk-test-"));
  const path = join(dir, "colormanager.db");
  run(path, SCHEMA_SQL);
  return wrap(path, () => rmSync(dir, { recursive: true, force: true }));
}

/** Opens an existing database file, such as a backup, without applying the schema. */
export function openTestDatabase(path) {
  if (!existsSync(path)) throw new Error(`No database at ${path}`);
  return wrap(path, () => {});
}

export function fileExists(path) {
  return existsSync(path);
}

export function listDir(path) {
  return readdirSync(path);
}
