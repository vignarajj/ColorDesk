# ADR-0007: Log failures locally, without URLs, paths or text people typed

- **Status:** Accepted
- **Date:** 2026-11-18
- **Supersedes:** none
- **Superseded by:** none

## Context

The app had no log. Several failures were swallowed: a color pick that failed looked the same as one that
was cancelled, and the copy buttons said "Copied" whether or not anything was copied. When something went
wrong there was nothing to look at and nothing a person could send with a problem report.

The app is local-first ([ADR-0002](0002-local-first-search-is-opt-in.md)): nothing leaves the computer
unless asked for. Whatever is logged therefore stays on disk, and is something people are asked to share
when they report a problem.

## Decision

The app writes a small log of failures to `~/Library/Logs/com.vignarajj.colordeskmanager/`, one file of at
most 512 KiB, rotated, using `tauri-plugin-log`. Every message passes through one redaction step before it
is written: a URL becomes its host, a path under a home folder becomes `~`, control characters and line
breaks are removed (so a message cannot forge a second log line), and the length is capped. Failures the
person can act on are also shown in the window. The window writes to the log through one backend command,
so there is no second logging dependency in the front end.

## Options Considered

### Option A: A local file log with redaction, and the failure shown too — chosen
- Why it was chosen: it gives a real artifact for a problem report without sending anything anywhere.

### Option B: No log — rejected
- Why rejected: failures left no trace, and the swallowed ones misled people.

### Option C: Send crash or error reports to a server — rejected
- Why rejected: it breaks the local-first promise, and needs infrastructure and consent flows this project
  does not have.
- What would make us reconsider: a deliberate, opt-in reporting feature.

### Option D: Log in full, including URLs and inputs — rejected
- Why rejected: people are asked to share the file, and what they typed or the pages they looked at would
  go with it.

### Option E: Use only the macOS unified log — not evaluated
- Whether it would be easier for people to send was not checked; a plain file is simple to find and attach.

## Consequences

### Positive
- A forced failure was checked in the real app: it produced one redacted line.
- Tests fail if a failure stops being logged or if a URL path, query or home path reaches the log.

### Negative
- The redaction is pattern-based, so it can miss something unusual.
- The host of a site someone extracted from is still logged, so the file can name private sites. The README
  tells people to read it before sharing.
- One more dependency (`tauri-plugin-log`, with `fern` and `num_threads`).

## Compliance

Anything written to the log goes through `redact` (Rust) and names a command or a host, never typed text.
Do not log request bodies, pasted CSS, brand names, or whole URLs.

## Revisit When

An opt-in way to send a report is wanted, or a case is found where the redaction leaks.
