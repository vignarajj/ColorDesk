# Dependency review

## CBA-009 — Rust dependencies

Version 0.2.5 replaces the SQLite binding described in [ADR-0004](docs/adr/0004-accept-the-bundled-sqlite-advisory.md). See [ADR-0008](docs/adr/0008-retire-sqlite-exception.md). The old lockfile also contained rsa 0.9.10. The new lockfile omits it. No Rust advisories are ignored.

[fxhash 0.2.1](https://rustsec.org/advisories/RUSTSEC-2025-0057.html) remains an unmaintained transitive dependency. Track its dependents during upgrades. Review new warnings on every release.

## CBA-029 — Build tools

The development toolchain uses picomatch 4.0.7. The [upstream advisory](https://github.com/advisories/GHSA-fc5q-39xc-vjpf) has no listed fix at review time. Keep the exception scoped to this advisory and remove it when a patched version is available. Avoid untrusted glob patterns in build tooling.

## Release checks

Run the full [release checklist](docs/RELEASE.md) and review generated dependency notices when dependencies change. Report security issues through [SECURITY.md](SECURITY.md).
