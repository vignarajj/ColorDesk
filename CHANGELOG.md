# Changelog

All notable changes to ColorDesk Manager. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### 0.2.5 candidate

- Upgrade Tauri and the SQL plugin to use SQLite 3.54.1 and remove both Rust audit exceptions.
- Generate the Homebrew cask from the verified disk image and include versioned dependency source links.

### 0.2.4 candidate

- Clear a stale screen picker warning after a successful or cancelled retry. Preserve unrelated errors.

### 0.2.3 candidate

- Keep unsaved AI Extract inputs, pending requests and palettes when switching tabs.
- Show the selected Ollama model while offline, including custom models.
- Allow keyboard users to copy gradient CSS and confirm successful copies.

### 0.2.2 candidate

- Restore the angle and stops when reopening a gradient. Reject incomplete colors and keep saved CSS in preview order.
- Discard obsolete extraction results and Ollama health checks. Preserve a saved model when it is available.

### 0.2.1 candidate

- Replaced APCA with a WCAG 2.2 normal-text contrast ratio and an unrounded 4.5:1 check.
- Added pages for all saved items and full search-result token exports. Existing data stays in place.
- Updated cookie, url, form_urlencoded and serde_json. Replaced yanked Serde and pin-project-lite versions. Frontend audit failures now stop CI.
- Preserved Gatekeeper checks and staged the matching Homebrew cask with each universal build.

## [0.2.0] - 2026-11-21

This is the hardening work after the first audit. It was planned as 0.1.1 and will be released as 0.2.0,
because it changes behavior (web search is now opt-in, files and the program were renamed, options were
removed), which a patch number would hide. The details and the evidence for each
item are in [REMEDIATION_PLAN.md](REMEDIATION_PLAN.md).

### Security
- The address check for AI Extract now covers IPv6, names that resolve to private addresses, and every
  redirect, connects only to the addresses it checked, and caps response sizes. See
  [ADR-0006](docs/adr/0006-fetch-only-addresses-we-checked-and-bypass-proxies.md).
- The Ollama host must be a plain `http` or `https` address, and Settings warns when it is not on this
  computer.
- The webview has a Content Security Policy (it had none).
- Web search is off by default and opt-in, and Settings says what is sent.
  See [ADR-0002](docs/adr/0002-local-first-search-is-opt-in.md).
- Saving a PNG never replaces an existing file, and refuses anything that is not a PNG or is over 10 MiB.

### Fixed
- Typing a non-ASCII character into a hex field could crash the app.
- A failed database write or read used to show demo data or report "saved"; the error is now shown and
  nothing is reported as saved.
- Copied and saved OKLCH and Display-P3 values now describe the color shown. Earlier versions stored
  placeholders; the first launch repairs them from each swatch's hex, after saving a backup next to the
  database.
- AI Extract no longer returns an invented palette when Ollama is unavailable: it says so, labels a
  rule-based result, or reports an error. A URL containing `--` is fetched instead of being read as CSS.
- The app has a Quit item in the menu bar icon's menu, and a failed or crashed color pick no longer leaves
  the popover unable to hide. A global-shortcut conflict no longer stops the app from starting.
- Exports use valid, unique names (leading digits, reserved words, repeated names), the PNG card says how
  many swatches it left out, and imports accept `#RGB` and tell you when alpha was dropped.
- Settings were saved on every keystroke and could land out of order, so the last edit could be lost.
- Saving the same color twice created a duplicate once a minute had passed. A color, or a gradient, is now
  saved once however long ago the first copy was saved and whatever its name or source app, and the bookmark
  on the Picker is filled while the current color is saved, so it is clear before pressing it.
- Duplicates saved by earlier versions stayed in the list. The Swatches tab now says how many there are and
  offers **Remove duplicates**, which keeps the oldest copy of each color. Nothing is removed unless you press it.
- The Sandbox had no dark mode: Generate Dark Twin swapped the one palette, so a dark and a light version
  could not be compared. It now has a **Light** and a **Dark** side with a switch; the brand colors are shared.
  Its buttons and status labels also used the app's theme instead of the sandbox's own, which made them hard
  to read on a light sandbox in the dark theme, and its hover and border colors assumed a light surface.
- The model sometimes swapped a color's name and role (the title "Surface" over the role
  "Background_Dark_Primary"), and Apply to Sandbox then matched words inside the role and filled the wrong
  slots. The two are swapped back, in new results and in saved templates, and a role that is exactly Surface,
  Card, Primary or Accent now wins over one that only mentions it.
- A color chosen with the wheel, or typed in, was saved with the source app of an earlier loupe pick, and a
  gradient with the source app of a stop that was picked. The source app now belongs to the pick only: moving
  the wheel clears it, a color saved that way says "Manual", and a gradient says "Gradient". Run from a build
  folder (not the installed app), the picker also named itself as the source app; it now recognizes its own
  process.
- A failed color pick used to look the same as a cancelled one; it is now shown in the window and logged.
- The copy buttons said "Copied" even when copying failed; they now say it failed.
- Right-clicking in the window showed the web view's own menu ("Reload", "Inspect Element"). It is turned off,
  except on text fields, where Cut, Copy and Paste remain.
- Hovering a button in the dark theme could turn it white under light text (Save Gradient, Shuffle Roles,
  Dark Twin) or darken it (Ping, and the Swatches actions); hover now lightens them as in the header.
- Typing a web address into AI Extract showed "Http" and spelling suggestions. The address box, the search
  box, the import box, the Ollama host and the gradient stop fields no longer capitalize, correct, spell-check
  or autofill what is typed.
- The note shown for a page larger than 2 MiB (for example netflix.com) read like an error. It now says that
  only the first 2 MiB was scanned for colors and that colors defined later are missed.
- A crash while drawing a view used to leave a blank window. A view that crashes now shows a message with
  "Try again" and "Reload", the header and tabs keep working, and the error is written to the log.

### Changed
- The Sandbox explains itself. A sentence under the title says what it is for; a **Colors** list names the
  six colors (surface, card, text, primary, secondary, accent) with what each is used for and its hex, and
  all six can be edited (before, only three small unlabeled dots could, and surface, card and text could only
  be changed by Fix Contrast); it says that primary, secondary and accent are shared by Light and Dark. The
  preview's parts have plain names (Buttons, Card and status labels, Chart, Text contrast), the contrast
  score says what passes, and Shuffle Roles and Generate Dark Twin say what they do before they are pressed.
  Save theme and Copy CSS are text buttons instead of two bare icons.
- The product is called ColorDesk Manager everywhere it is shown. The network user agent is
  `ColorDeskManager/` followed by the app's version, the default PNG is `colordesk-palette.png`, and the program is
  `colordesk-manager`. The database file keeps its name so existing data is found.
  See [ADR-0005](docs/adr/0005-keep-the-database-name-after-renaming-the-app.md).
- Fix Contrast, Dark Twin and Shuffle Roles now work in OKLCH as documented, and the primary button's text
  is black or white by contrast.
- The "Vector-Line Gradient Scanner" is the "Gradient Builder", and the README has a "Not yet available"
  section. See [ADR-0003](docs/adr/0003-defer-unbuilt-features-and-say-so.md).
- The release binary is stripped of symbol names (19.5 MB to 15.9 MB).
- Dependencies were brought up to date: the Tauri JavaScript packages (2.12.5), motion 14, TypeScript 7, and
  Vite 8 with its React plugin 6. No application code needed to change for any of them.

### Removed
- The SearXNG search option, which was never implemented (a saved choice becomes offline).
- Three backend commands nothing used.

### Accessibility
- The views are real tabs: a tab list with a selected tab, a labelled tab panel, and arrow keys, `Home` and
  `End` to move between them.
- The color wheel can be driven from the keyboard and reports its hue, saturation and color to screen
  readers; gradient stops can be moved with the arrow keys.
- Keyboard focus is always visible, and animations stop when macOS is set to reduce motion.

### Added
- A README opening that says what the app is for and how to try it in two minutes, and `docs/DEMO.md`,
  a three-minute demo script with answers to common questions. The try-it CSS is pinned by a test.
- A **Keep in front** pin button in the header, after the Ollama status. Pinned, the window stays in front
  when focus moves to another app, and its header drags it anywhere on the screen. Unpinned, it behaves as
  before (hides when focus is lost, returns under the menu bar icon). Not remembered between launches.
- Saved themes can be opened again. The Sandbox's bookmark saved a theme that nothing showed. **Saved (n)**
  now lists the themes; open one to restore both sides and the side that was shown, or delete it. A theme
  keeps both the light and the dark side (earlier versions kept only the one on screen, and those still open).
  Saving the same colors twice keeps one and says "Already saved".
- Saved templates can be opened again. AI Extract had a **Template** button that saved a palette but nothing
  that showed it. **Saved (n)** now lists the templates; open one to use its colors, or delete it. Saving the
  same template twice keeps one and says "Already saved".
- A small local log of failures (`~/Library/Logs/com.vignarajj.colordeskmanager/`), written without URLs,
  home-folder paths or anything you typed. See
  [ADR-0007](docs/adr/0007-log-failures-locally-without-user-text.md).
- An MIT license, this changelog, architecture decision records, and a status note and project layout in
  the README.
- Continuous integration (`scripts/ci.sh` and a GitHub Actions workflow), with the toolchains pinned.
- A message in the window when a startup problem was found.

### Dependencies
- `vite` is declared directly (a fresh install could not build). `@testing-library/jest-dom` 7.0.1 and
  `jsdom` 31.0.1 replace deprecated releases.
- Known advisories that were looked at are listed with a reason in `pnpm-workspace.yaml` and
  `src-tauri/.cargo/audit.toml`; see [ADR-0004](docs/adr/0004-accept-the-bundled-sqlite-advisory.md).

## [0.1.0]

The first version: a menu bar color picker with a screen loupe, gradient builder, swatch history, an APCA
component sandbox, and an AI brand extractor using a local Ollama model.
