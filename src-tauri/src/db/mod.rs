use tauri_plugin_sql::{Migration, MigrationKind};

pub const INITIAL_SCHEMA_SQL: &str = include_str!("schema.sql");

pub fn migrations() -> Vec<Migration> {
    vec![Migration {
        version: 1,
        description: "create swatches, templates, component_themes, and app_settings tables",
        sql: INITIAL_SCHEMA_SQL,
        kind: MigrationKind::Up,
    }]
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::{Path, PathBuf};
    use std::process::Command;
    use std::sync::atomic::{AtomicU64, Ordering};

    // These tests run the real schema in the real SQLite that ships with macOS, the same engine the
    // app uses, instead of looking for words in the SQL text.
    const SQLITE: &str = "/usr/bin/sqlite3";

    /// FNV-1a, 64 bit: a small stable fingerprint, so no hashing dependency is needed.
    fn fingerprint(bytes: &[u8]) -> u64 {
        bytes.iter().fold(0xcbf29ce484222325u64, |hash, byte| {
            (hash ^ u64::from(*byte)).wrapping_mul(0x100000001b3)
        })
    }

    struct TempDb(PathBuf);

    impl TempDb {
        fn new() -> Self {
            static NEXT: AtomicU64 = AtomicU64::new(0);
            let dir = std::env::temp_dir().join(format!(
                "colordesk-schema-{}-{}",
                std::process::id(),
                NEXT.fetch_add(1, Ordering::SeqCst)
            ));
            std::fs::create_dir_all(&dir).unwrap();
            TempDb(dir.join("colormanager.db"))
        }

        /// Runs SQL and returns what SQLite printed; a failing statement fails the test.
        fn run(&self, script: &str) -> String {
            let output = Command::new(SQLITE)
                .args(["-bail", self.0.to_str().unwrap(), script])
                .output()
                .unwrap();
            assert!(
                output.status.success(),
                "sqlite3 failed on {script:?}: {}",
                String::from_utf8_lossy(&output.stderr)
            );
            String::from_utf8_lossy(&output.stdout).trim().to_string()
        }

        fn migrated() -> Self {
            let db = TempDb::new();
            db.run(INITIAL_SCHEMA_SQL);
            db
        }

        fn lines(&self, query: &str) -> Vec<String> {
            self.run(query).lines().map(str::to_string).collect()
        }
    }

    impl Drop for TempDb {
        fn drop(&mut self) {
            if let Some(dir) = Path::new(&self.0).parent() {
                std::fs::remove_dir_all(dir).ok();
            }
        }
    }

    #[test]
    fn migration_one_is_exactly_what_shipped() {
        // An applied migration is checksummed by the SQL plugin: editing schema.sql would make
        // every existing database refuse to open. A change to the schema is a new migration.
        assert_eq!(
            fingerprint(INITIAL_SCHEMA_SQL.as_bytes()),
            0xc4156f73f6c8d4b3,
            "schema.sql (migration 1) changed; add a version 2 migration instead of editing it"
        );
        let all = migrations();
        assert_eq!(all[0].version, 1);
        assert!(matches!(all[0].kind, MigrationKind::Up));
        let versions: Vec<_> = all.iter().map(|m| m.version).collect();
        assert!(
            versions.windows(2).all(|w| w[0] < w[1]),
            "versions must increase: {versions:?}"
        );
    }

    #[test]
    fn the_schema_creates_the_tables_and_indexes_the_app_uses() {
        let db = TempDb::migrated();
        assert_eq!(
            db.lines("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"),
            ["app_settings", "component_themes", "swatches", "templates"]
        );
        assert_eq!(
            db.lines("SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%' ORDER BY name"),
            ["idx_swatches_hex", "idx_swatches_name", "idx_swatches_source_app"]
        );
    }

    #[test]
    fn swatch_columns_are_the_ones_the_front_end_reads() {
        // src/lib/db.ts selects and inserts exactly these columns.
        let db = TempDb::migrated();
        assert_eq!(
            db.lines("SELECT name FROM pragma_table_info('swatches') ORDER BY cid"),
            [
                "id",
                "hex",
                "oklch",
                "display_p3",
                "is_wide_gamut",
                "name",
                "source_app",
                "bundle_id",
                "kind",
                "gradient_css",
                "created_at"
            ]
        );
        assert_eq!(
            db.lines("SELECT name FROM pragma_table_info('app_settings') ORDER BY cid"),
            ["key", "value"]
        );
    }

    #[test]
    fn running_the_schema_again_keeps_existing_data() {
        let db = TempDb::migrated();
        db.run("INSERT INTO swatches (hex, oklch, display_p3, name) VALUES ('#00A389', 'o', 'p', 'Keep me')");
        db.run(INITIAL_SCHEMA_SQL);
        assert_eq!(db.run("SELECT name FROM swatches"), "Keep me");
    }

    #[test]
    fn defaults_fill_in_what_a_minimal_insert_leaves_out() {
        let db = TempDb::migrated();
        db.run(
            "INSERT INTO swatches (hex, oklch, display_p3, name) VALUES ('#00A389', 'o', 'p', 'n')",
        );
        assert_eq!(
            db.run("SELECT kind, is_wide_gamut FROM swatches"),
            "solid|0"
        );
        let created = db.run("SELECT created_at FROM swatches");
        assert_eq!(
            created.len(),
            19,
            "created_at should look like YYYY-MM-DD HH:MM:SS, got {created:?}"
        );
        // The 60-second duplicate check compares created_at with datetime('now'), so the formats must agree.
        assert_eq!(
            db.run("SELECT created_at <= datetime('now') FROM swatches"),
            "1"
        );
    }

    #[test]
    fn required_columns_reject_missing_values() {
        let db = TempDb::migrated();
        let rejected = Command::new(SQLITE)
            .args([
                db.0.to_str().unwrap(),
                "INSERT INTO swatches (hex) VALUES ('#000000')",
            ])
            .output()
            .unwrap();
        assert!(
            !rejected.status.success(),
            "a swatch without a name and colors should be refused"
        );
        let rejected = Command::new(SQLITE)
            .args([
                db.0.to_str().unwrap(),
                "INSERT INTO app_settings (key, value) VALUES ('a', 'b'), ('a', 'c')",
            ])
            .output()
            .unwrap();
        assert!(!rejected.status.success(), "a setting key must be unique");
    }
}
