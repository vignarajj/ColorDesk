CREATE TABLE IF NOT EXISTS swatches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    hex TEXT NOT NULL,
    oklch TEXT NOT NULL,
    display_p3 TEXT NOT NULL,
    is_wide_gamut INTEGER NOT NULL DEFAULT 0,
    name TEXT NOT NULL,
    source_app TEXT,
    bundle_id TEXT,
    kind TEXT NOT NULL DEFAULT 'solid', -- 'solid' | 'gradient'
    gradient_css TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_swatches_name ON swatches(name);
CREATE INDEX IF NOT EXISTS idx_swatches_hex ON swatches(hex);
CREATE INDEX IF NOT EXISTS idx_swatches_source_app ON swatches(source_app);

CREATE TABLE IF NOT EXISTS templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    source_url TEXT,
    tokens_json TEXT NOT NULL,
    rationale TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS component_themes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'light',
    palette_json TEXT NOT NULL,
    apca_lc REAL NOT NULL DEFAULT 0.0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
