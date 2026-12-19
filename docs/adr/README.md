# Architecture decision records

Why the project is shaped the way it is: the context, the options that were rejected, and what would make
us reconsider. A record is never edited after it is accepted; a change of mind is a new record that
supersedes the old one.

| Record | Decision | Status |
|---|---|---|
| [0001](0001-distribute-unsigned-for-0-1-1.md) | Distribute the app unsigned for 0.1.1 | Accepted |
| [0002](0002-local-first-search-is-opt-in.md) | Everything stays on this computer unless asked; web search is opt-in | Accepted |
| [0003](0003-defer-unbuilt-features-and-say-so.md) | Document unbuilt features as "not yet available" instead of building them for 0.1.1 | Accepted |
| [0004](0004-accept-the-bundled-sqlite-advisory.md) | Accept the bundled SQLite advisory until the plugin can move | Superseded by 0008 |
| [0005](0005-keep-the-database-name-after-renaming-the-app.md) | Keep the database file name and bundle identifier after renaming the app | Accepted |
| [0006](0006-fetch-only-addresses-we-checked-and-bypass-proxies.md) | Fetch only addresses we checked, and bypass system proxies | Accepted |
| [0007](0007-log-failures-locally-without-user-text.md) | Log failures locally, without URLs, paths or text people typed | Accepted |
| [0008](0008-retire-sqlite-exception.md) | Retire the SQLite exception | Accepted |
