# ColorDesk Manager guide

[Back to the README](../README.md)

## Using the menu bar icon

ColorDesk Manager lives in the menu bar and has no Dock icon.

- **Left-click** the icon to show or hide the window. The **X** in the window only hides it.
- **Right-click** the icon for the menu: **Show/Hide ColorDesk Manager** and **Quit ColorDesk Manager** (`Cmd+Q` while the menu is open). Quit is the only way to close the app.
- **`Cmd+Shift+C`** shows or hides the window from anywhere. If another app already holds that shortcut, ColorDesk Manager still starts: a message at the top of the window says so, and the menu bar icon keeps working.
- **Keep in front** (the pin button right after the Ollama status in the header) pins the window: it stays in front when you click another app instead of hiding, the header becomes a handle you can drag to move it anywhere on the screen, and it keeps that place when you show it again. Press the button again to let it hide on focus loss and return under the menu bar icon. The **X**, the menu bar icon and `Cmd+Shift+C` still hide it. The pin is not remembered: the window starts unpinned each time the app starts.
- **PNG Card** (Swatches tab) saves `colordesk-palette.png` to your Downloads folder and shows the file name it used. It never replaces a file: if the name is taken it saves `colordesk-palette-1.png`, `-2`, and so on. Only a real PNG up to 10 MiB is written.

## Keyboard and accessibility

- **Views:** press `Tab` to reach the row of views, then use `Left` and `Right` to switch (it wraps around), and `Home` or `End` for the first or last. The view itself can then be reached with `Tab`.
- **Color wheel:** focus it, then `Left` and `Right` turn the hue and `Up` and `Down` change the saturation. `Shift` moves ten at a time. It is announced as a slider whose value is the hue and whose text gives the hue, the saturation and the hex.
- **Gradient stops:** focus a stop and press `Left` or `Right` to move it one percent (ten with `Shift`).
- **Focus** is always shown with a visible ring.
- **Reduced motion:** if macOS is set to *Reduce motion*, the app's animations and transitions are turned off.

This was tested with automated checks of the roles, keys and values. It has not been tried with VoiceOver yet.

## Import, export and history details

- **Importing** reads CSS custom properties, Tailwind v4 `@theme`, W3C Design Token JSON, or a bare list of colors. `#RGB` is expanded to `#RRGGBB`. A color with an alpha channel (`#RRGGBBAA` or `#RGBA`) is imported without the alpha, and a note says so. A value that is not a hex color is skipped, and a note says so. Short colors in a bare list are read only when the text is nothing but colors, so "issue #123" is not taken for one.
- **Exporting** gives every token a distinct name: repeated names get `-2`, `-3` (CSS, Tailwind, W3C JSON) or `2`, `3` (SwiftUI, Flutter). A name that starts with a digit gets a `color` prefix (`500` becomes `color500`), and a name that is a reserved word in that language gets a `Color` suffix (`default` becomes `defaultColor`).
- **PNG Card** draws the first five swatches and writes "+N more" when there are others.
- **Duplicate saves.** A color is saved once. Saving a solid color that is already in Swatches, or a gradient with the same angle and stops, does nothing and says "Already saved", whenever the first copy was saved and whatever its name or source app (the letter case of the hex is ignored). A screen pick saves the color by itself, so pressing the bookmark afterwards says "Already saved". The bookmark on the Picker is filled (dark in the light theme, white in the dark theme) while the current color is saved. Importing a palette skips colors that are already saved and says how many; the earlier copy keeps its own name. Delete a swatch in the Swatches tab to be able to save it again. Copies saved by earlier versions are not removed by themselves: when any exist, the Swatches tab says how many and offers **Remove duplicates**, which deletes the later copies and keeps the oldest of each color. Colors that only look alike (`#FA890F` and `#E98720`) are different colors and are kept. History has no size limit yet. Swatches, themes and templates show 50 items per page. Copy All exports colors from every page. With a search active, Copy matches exports all matching colors.
- **Settings** are written once you pause typing, and any pending change is saved when the window is hidden.

## AI Extract: what it does and what it never does

Type a website URL, a brand name, or paste some CSS, then press **Extract**.

**What it reads**
- A URL starting with `http://` or `https://` is fetched (a URL is recognised first, so `https://my--shop.com` is fetched, not treated as CSS). The page's inline `<style>` text and up to two linked stylesheets (the first 24,000 characters of each) are read, with an 8-second timeout per request.
- Text with `{`, a `--name:` custom property, or a leading `#` is treated as pasted CSS and is not fetched.
- Anything else is a brand name. A web search (DuckDuckGo, `html.duckduckgo.com`) is made only when **Search Grounding Provider** in Settings is set to *DuckDuckGo Grounding*; the name or URL you typed is sent to DuckDuckGo in that case. The default is *Offline-Only Mode*, which makes no search; a choice you saved earlier is kept.

**What the model is sent** (only to the Ollama host set in Settings, `http://localhost:11434` by default): what you typed, the list of hex colors found, and up to 3,000 characters of context: the color declarations from the CSS, or the search snippets. The context sits inside `<data>` delimiters and the model is told to treat it as untrusted evidence. The model has up to 60 seconds to answer.

**What you can get back**
| Result | Meaning |
|---|---|
| AI rationale | The model chose the colors. The badge beside it says where the evidence came from: *page CSS*, *pasted CSS*, *web search*, or *model knowledge only* (nothing was found, so the model answered from memory; the result says to verify them). |
| **Heuristic (Ollama unavailable)** | Ollama did not answer, but at least two colors were found in the source. Fixed rules pick the roles: a CSS variable named like `bg`, `card`, `primary` or `accent` decides its role (foreground, text and border variables are skipped); otherwise the darkest low-saturation colors become Surface and Card, and the most saturated colors become Primary and Accent. A role with no matching color is left out. Review these before using them. |
| An error | Ollama did not answer and fewer than two colors were found. The message says why. |

It never returns a built-in or remembered palette: every color shown was found in the source or returned by the model. Anything that could not be fetched (a 404, a blocked search) is listed under the result as a warning. **Template**, **Sandbox** and **Export** are available only when there is a result.

**Saved templates.** **Template** keeps the colors and the rationale. **Saved (n)** at the top right of the tab lists them, newest first: open one to bring its colors back (then send them to the Sandbox or export them to Swatches), or delete it with the trash icon. The same title with the same colors is kept once; extracting the site again and getting other colors saves another template.

**Names and roles.** Each color has a role (Surface, Card, Primary or Accent) and a name. The model sometimes writes them the wrong way round (the name "Surface" with a role like "Background_Dark_Primary"); when the role is not one of the four but the name is, the app swaps them back, including for templates saved earlier. Sandbox takes the color whose role is exactly Surface, Card, Primary or Accent, and only then one whose role merely mentions it.

## Security notes: what AI Extract will and won't fetch

AI Extract makes requests to addresses a user types in, so those requests are restricted. These rules apply to the page, every stylesheet, every search request, and every redirect hop:

- **Only `http://` and `https://`.** `file:`, `ftp:` and other schemes are refused.
- **Only public addresses.** The names `localhost`, `*.localhost` and `*.local` are refused. A host name is looked up and **every** address it resolves to must be public, so a name that points at `127.0.0.1` (for example `localtest.me`) is refused. Refused addresses include loopback, private (`10/8`, `172.16/12`, `192.168/16`), link-local (`169.254/16`, which covers cloud metadata), carrier-grade NAT (`100.64/10`), documentation, benchmarking, multicast and reserved ranges, and their IPv6 equivalents. IPv6 forms that wrap an IPv4 address (IPv4-mapped, NAT64, 6to4) are judged by the address inside. Alternative spellings such as `2130706433` or `0x7f.0.0.1` are normalised before the check.
- **The checked addresses are the ones used.** The connection goes to the addresses that passed the check, so a second lookup cannot send it elsewhere. Because of this, requests **bypass system proxy settings**: a site reachable only through a proxy cannot be extracted.
- **Redirects are followed by hand**, at most 5, and each target is checked the same way.
- **Size limits.** A page is read up to 2 MiB and a stylesheet up to 512 KiB; reading stops there and the result carries a warning. Search results use the page limit.
- **The Ollama host** (Settings) must be a plain `http://` or `https://` address with no username, password, query or fragment. Local addresses are allowed, because that is where Ollama normally runs. If it is not on this computer, Settings warns that the host receives the text collected from websites.

Residual risk: a public site chosen by whoever supplies the input can still be fetched. That is what the feature does. Such a site sees a request from this computer's IP address with the user agent `ColorDeskManager/<app-version>`. Nothing fetched is executed (no JavaScript runs); the text is only scanned for colors and given to the model as data.

## Development

### Continuous integration

`scripts/ci.sh` is the one definition of "the build is good", and the GitHub Actions workflow (`.github/workflows/ci.yml`) only calls it. So to reproduce a CI failure, run the same script on your Mac:

```zsh
scripts/ci.sh                  # every stage, stopping at the first failure
scripts/ci.sh fmt clippy       # only some stages
scripts/ci.sh --list           # install fmt typecheck test-frontend build-frontend clippy test-rust audit
```

- **What runs:** a frozen-lockfile install, `cargo fmt --check`, the type-check, the front-end tests, the front-end build, `cargo clippy -D warnings`, the Rust tests, and the dependency audits (`pnpm audit` and `cargo audit`).
- **Advisories.** An advisory that was looked at and is being tracked is listed, with its reason and its issue, in `pnpm-workspace.yaml` (`auditConfig`) and `src-tauri/.cargo/audit.toml`. Any other advisory fails the build. Add an entry only with a reason.
- **Versions are pinned:** pnpm by `packageManager` in `package.json`, Rust by `rust-toolchain.toml`, Node 26 and the macOS 15 runner in the workflow, and every GitHub Action by commit.
- **The audit stage needs** `cargo install cargo-audit --locked`.
- **The slow universal (Apple silicon and Intel) app** is not built on every push. Run the workflow by hand from the Actions tab to build an unsigned `.dmg` and keep it as an artifact for 7 days.

### Project layout

| Path | What is there |
|---|---|
| `src/` | The React UI: `App.tsx` (the shell and the tabs), `hooks/` (the app's state: saved settings, the theme, the Ollama connection, and the picker), `components/` (one file per tab), and `lib/` (database access, token import/export, WCAG contrast and OKLCH color math, the color wheel, the one-time repair) |
| `src/test-support/` | Test-only helpers: a real-SQLite database, a stand-in for the Tauri `invoke`, and repository readers for the docs-versus-code checks |
| `src-tauri/src/` | The Rust side: `ai/extractor.rs` (the brand extractor and its fetch guard), `color/` (conversion, naming, gradients), `platform/macos.rs` (the screen sampler), `db/` (schema and migrations), and `lib.rs` (the app, tray and commands) |
| `scripts/ci.sh` and `.github/workflows/` | The checks and the workflow that runs them |
| `scripts/colordesk-manager.rb.in` | Template for the cask staged by the release script |
| `REMEDIATION_PLAN.md` | The audit, the decisions, and the status of every fix |

### Releasing

`scripts/release.sh 0.2.5` requires a clean tree. It updates app manifests, runs CI and stages the disk image, notices, SHA-256 and matching cask in `release/v0.2.5/`. Publish the generated cask only after verifying the release download. See [release checks](RELEASE.md) before publishing.

### Content Security Policy

The webview runs under a strict policy set in `src-tauri/tauri.conf.json`: scripts only from the app itself (no inline scripts, no `eval`), styles from the app plus inline styles (React sets some), no images, fonts or network connections from outside the app, and `connect-src` limited to the Tauri IPC channel. This keeps injected markup from running or calling out, and it means the front end must not load anything from a CDN.

- `csp` is used in release builds. `devCsp` is the development version: it also allows inline scripts, which Vite's React refresh injects, and the Vite server and its websocket on `localhost:1420`. Keep the two in step when you add a directive.
- If something stops working only in a release build, build a debug app (see below), open its web inspector and look for "Refused to ..." messages: they name the directive to adjust.
- Tauri does not appear to enforce `devCsp` against the Vite dev server (checked with `eval` and an injected inline script, both of which ran), so `tauri dev` is not a test of the release policy. Check a built app, for example `pnpm tauri build --debug --no-bundle`.

## Troubleshooting

**A red "Couldn't save…" or "Couldn't load swatches…" message appears.** The app could not read or write its database, and it tells you instead of pretending the action worked. The message includes the underlying reason. Nothing is kept in memory as a substitute, so an unsaved swatch, theme or template has not been stored.

Swatches, themes, templates and settings live in one SQLite file:

```
~/Library/Application Support/com.vignarajj.colordeskmanager/colormanager.db
```

To start from an empty database, quit the app (right-click the menu bar icon and choose **Quit ColorDesk Manager**), move the database aside rather than deleting it, and relaunch. The database runs in write-ahead-log mode, so move its `-wal` and `-shm` side files too if they exist. The app creates a new database and applies its migrations on first use:

```zsh
cd ~/Library/Application\ Support/com.vignarajj.colordeskmanager
mkdir -p ~/Desktop/colordesk-old && mv colormanager.db* ~/Desktop/colordesk-old/
```

## Color values and the one-time repair

OKLCH and Display-P3 are computed from the color itself, in Rust, so the OKLCH, HEX and Display-P3 values you copy or save always describe the same color. A color picked from the screen is stored with the sampler's own Display-P3 value. The badge reads **sRGB** for ordinary colors and **Display-P3 (wide)** only when a picked color falls outside sRGB. Colors that you type, import, or select from a swatch are derived from their hex, which is always inside sRGB.

Earlier versions saved a placeholder instead of the real Display-P3 value (and imports and AI Extract exports also saved a placeholder OKLCH value). The first time this version starts, it replaces those placeholders by recomputing them from each swatch's hex:

- It only replaces placeholder values. Real values, names, sources, wide-gamut flags and dates are left as they are.
- A wide-gamut pick keeps its flag, but its original Display-P3 value cannot be recovered from the clamped hex, so the repaired value is the sRGB color expressed in Display-P3.
- Before changing anything it checks the database for corruption and saves a backup next to it, named `colormanager.db.bak-<timestamp>` in the same folder as the database (see Troubleshooting). It checks again afterwards, and it never overwrites an existing backup.
- If the backup or a check fails, nothing is changed and the app shows an error. It runs once and records that in the database.

To undo the repair, quit the app, move `colormanager.db` (and any `-wal` and `-shm` files) aside, and copy the backup to `colormanager.db`. The repair runs again on the next launch because the backup predates it. Backups are never deleted automatically, so remove them yourself once you are satisfied. Only restore trusted backups. See [ADR-0008](adr/0008-retire-sqlite-exception.md).
