# Contributing to ColorDesk Manager

Use the macOS toolchain in the README. Run `scripts/ci.sh` from the repository root. For a UI change, check the 420 × 580 popover in both themes and with keyboard navigation. Include a failing regression test for a bug when practical.

Keep saved data compatible. Do not edit the existing SQLite migration. Add a migration and an upgrade test if the schema changes. Preserve local operation without Ollama and keep web search opt-in.

Describe what changed, how it was tested and any remaining limits. Use synthetic data in screenshots and fixtures. Follow SECURITY.md for sensitive reports. Contributions are under the project’s MIT license.
