# ADR-0008 — Retire the SQLite audit exception

- **Status:** Accepted
- **Date:** 2026-12-19
- **Supersedes:** [ADR-0004](0004-accept-the-bundled-sqlite-advisory.md)

## Context

The previous SQL plugin locked SQLite to an affected release. The updated plugin accepts SQLx 0.9.1, which allows a patched SQLite binding.

## Decision

Use the locked Tauri 2.13.1 and SQL plugin 2.7.0 with libsqlite3-sys 0.40.0, bundling SQLite 3.54.1. Remove both Rust audit exceptions. Check the lockfile and both Mac targets before release.

## Options Considered

We rejected keeping the SQLite exception after a compatible upstream release became available. A private SQLite fork would require separate maintenance.

## Consequences

Build a fresh universal package. Preserve the bundle identifier, database path and migrations. Exercise upgrade, backup and restore using disposable data before distribution.

## Revisit When

Recheck the [advisory](https://rustsec.org/advisories/RUSTSEC-2026-0459.html) whenever the SQL plugin or SQLite binding changes.
