# ADR-0004: Accept the bundled SQLite advisory until the plugin can move

- **Status:** Accepted
- **Date:** 2026-11-18
- **Supersedes:** none
- **Superseded by:** none

## Context

`cargo audit` reports RUSTSEC-2026-0459 (CVE-2026-119375) against `libsqlite3-sys` 0.30.1, which bundles
a SQLite older than 3.54.0. That SQLite can return uninitialized memory when a process opens a database
file together with a sibling write-ahead-log (`-wal`) file whose page size differs. The attack is local
and needs the victim to open a crafted pair of files. The fixed crate is `libsqlite3-sys` 0.39.0 or newer.

The crate is compiled into the app through `tauri-plugin-sql` 2.6.0, which requires `sqlx` 0.8, whose
`sqlx-sqlite` 0.8.6 requires `libsqlite3-sys` `^0.30.1`. `sqlx` 0.9.1 allows versions below 0.41, but the
plugin's only newer releases are 3.0 alphas, and none of the stable 2.x releases uses `sqlx` 0.9.

How the app opens databases was checked in the code: only its own `colormanager.db`, in its own
application-data folder, is ever opened. Backups are written with `VACUUM INTO`, and a restore means the
person copies back a file the app wrote. No feature opens a database someone else supplied.

## Decision

The advisory is accepted for now and listed, with its reason and this record, in
`src-tauri/.cargo/audit.toml`. Any other advisory still fails CI.

## Options Considered

### Option A: Accept, document, and re-check on every CI run — chosen
- Why it was chosen: exposure needs a crafted database and WAL file placed where the app reads its own
  data, which already means write access to that person's files; and no compatible fix exists.

### Option B: Patch or fork `sqlx` or the plugin to use `libsqlite3-sys` 0.39 — rejected
- Why rejected: `sqlx` 0.8.6 pins the older crate, so this means maintaining a fork of a data layer.
- What would make us reconsider: the exposure changing, or no upstream fix appearing for a long time.

### Option C: Replace the plugin with direct SQLite access from Rust — rejected for 0.1.1
- Why rejected: it rewrites the whole data layer and its tests for a risk this narrow.
- What would make us reconsider: the same two conditions as B.

### Option D: Link the operating system's SQLite instead of the bundled one — not evaluated
- Whether the plugin's build can do this, and whether the system version is patched, was not checked.

## Consequences

### Positive
- No fork to maintain; the tracked advisory stays visible in CI.

### Negative
- The app ships a SQLite with a known, narrow vulnerability until upstream moves.

### Neutral / accepted trade-offs
- The README tells people to restore only backups this app made.

## Compliance

Do not add a feature that opens a database file the app did not create (for example a "load database"
command) without reopening this decision.

## Revisit When

A stable `tauri-plugin-sql` requires `sqlx` 0.9 or newer, `sqlx` 0.8 is patched, or any feature would
open a database from outside the app.
