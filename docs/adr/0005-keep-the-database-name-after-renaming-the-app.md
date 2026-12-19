# ADR-0005: Keep the database file name and bundle identifier after renaming the app

- **Status:** Accepted
- **Date:** 2026-11-18
- **Supersedes:** none
- **Superseded by:** none

## Context

The app was first called "ColorManager" and was renamed "ColorDesk Manager". Its data lives in
`~/Library/Application Support/com.vignarajj.colordeskmanager/colormanager.db`, and the migration system
is keyed to the database name `sqlite:colormanager.db`. The old name also appeared in the user agent, the
default PNG name, the cask, the crate and the documentation.

## Decision

Everything a person sees was renamed. The database file name (`colormanager.db`, and the `.bak-` backups
named after it) and the bundle identifier were deliberately not. A test pins both.

## Options Considered

### Option A: Rename what is visible, keep the data identifiers — chosen
- Why it was chosen: an install that opens a database with a new name finds an empty one, and the old
  data is left behind with no sign of it.

### Option B: Rename the database file and the identifier too — rejected
- How it would work: an appended migration, plus moving the file on first launch.
- Why rejected: it is a data migration with its own risk, for a name nobody reads.
- What would make us reconsider: a need that is worth that risk, handled as its own approved change.

## Consequences

### Positive
- Existing installs keep their data across the rename.

### Negative
- The old name stays in file names and in the Troubleshooting section, which can look like a leftover.

## Compliance

Do not change `sqlite:colormanager.db` or the bundle identifier as part of a naming cleanup.

## Revisit When

A deliberate data migration is planned.
