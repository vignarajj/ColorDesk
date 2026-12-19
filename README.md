# ColorDesk Manager

Pick a color anywhere on your Mac, test it on a light or dark interface, and copy it into your project. ColorDesk lives in the menu bar and saves your swatches locally.

**[v0.2.5](https://github.com/vignarajj/ColorDesk/releases/tag/v0.2.5)** · macOS 13+ · Apple silicon and Intel · [MIT license](LICENSE)

[Install](#installation) · [Try it](#try-it-in-two-minutes) · [Privacy](#privacy) · [Developer setup](#development-and-tests) · [User guide](docs/GUIDE.md)

## Installation

### Homebrew tap

Review the [cask](Casks/colordesk-manager.rb) before installing. If Homebrew requires trust, the middle command grants it only to ColorDesk Manager. Skip that line on older Homebrew versions without `brew trust`.

```zsh
brew tap vignarajj/colordesk https://github.com/vignarajj/ColorDesk
brew trust --cask vignarajj/colordesk/colordesk-manager
brew install --cask vignarajj/colordesk/colordesk-manager
```

The distribution build is unsigned and unnotarized. macOS may block the first launch. Review [Apple’s guidance](https://support.apple.com/en-us/102445) and verify the download before opening it. Stop if macOS reports damage or malware.

Quit ColorDesk before upgrading. A regular Homebrew uninstall keeps your data. **Using `--zap` deletes local data and backups.**

### Build from source

Install the [development prerequisites](#development-and-tests) first.

```zsh
git clone https://github.com/vignarajj/ColorDesk.git
cd ColorDesk
pnpm install --frozen-lockfile
pnpm tauri build --bundles app
open "src-tauri/target/release/bundle/macos/ColorDesk Manager.app"
```

Look for the icon in the **menu bar**. ColorDesk has no Dock icon. Press **⌘⇧C** to open or hide the panel. Pin it to keep it visible while switching apps. Right-click the menu bar icon to quit.

## Try it in two minutes

1. Open **Picker → Pick Loupe** and click a color anywhere on screen. Open **Swatches** to find it again.
2. Open **AI Extract**, paste the CSS below and click **Extract**. This example works without Ollama.
3. Choose **Sandbox** to preview the palette. Switch between Light and Dark and check the text contrast on the card. If it fails, try **Fix Contrast**.
4. Click **Copy CSS** in Sandbox. For other formats, return to **AI Extract**, choose **Export** to add the colors to Swatches, then select a format there.

```css
:root { --bg: #0b0d12; --card: #141821; --primary: #5e6ad2; --accent: #18b394; }
```

## Features

| Tool | What you can do |
| --- | --- |
| Picker | Sample a pixel with the macOS loupe and copy HEX, OKLCH or a Tailwind token. |
| Gradient Builder | Edit stops, change the angle, copy CSS and reopen saved gradients. |
| Swatches | Search history, import colors and export CSS, Tailwind v4, SwiftUI, Flutter or W3C design tokens. |
| Sandbox | Preview buttons, cards and charts. Check normal text against its card using the WCAG AA threshold of 4.5:1. This checks a single color pair. |
| AI Extract | Start with CSS, a URL or a brand name. Inspect the source badge and rationale, then save the palette as a template. |

**PNG Card** saves a preview of the first five matching colors to `colordesk-palette.png` in Downloads. ColorDesk adds a number if the filename is already taken.

### Screenshots

These examples show v0.2.0. The current Sandbox displays a WCAG contrast ratio.

| Picker | AI Extract | Sandbox |
| --- | --- | --- |
| ![Picker and gradient stops](docs/images/picker.jpg) | ![Extracted palette with its source](docs/images/ai-extract.jpg) | ![Light and dark palette controls](docs/images/sandbox.jpg) |

## Local Ollama Setup

Ollama is optional. With Ollama running, pull a model in Terminal.

```zsh
ollama pull qwen2.5:7b
```

In **Settings**, connect to `http://localhost:11434` and select the model. When Ollama is unavailable, extraction can use fixed rules if it finds at least two distinct colors. Check the result badge before relying on a palette. A model can answer from memory.

## Privacy

Color picking, local history, gradients, contrast checks and exports work offline. Swatches, themes, templates and settings live in SQLite on your Mac.

- ColorDesk checks the configured Ollama host at startup and when reconnecting. A remote host receives your extraction input and collected page text.
- Entering a website and pressing **Extract** contacts that site. The user agent starts with `ColorDeskManager/` followed by the app version.
- Web search is off by default. Enabling DuckDuckGo grounding can send the brand or URL to DuckDuckGo.

See the [guide](docs/GUIDE.md) for fetch restrictions, keyboard controls, backup and recovery. Only restore trusted databases. See the [SQLite upgrade decision](docs/adr/0008-retire-sqlite-exception.md).

## Permissions

ColorDesk uses the native macOS color sampler and registers a global shortcut. The app does not request Screen Recording, Accessibility or Input Monitoring. Copy actions write to the clipboard. PNG export writes to Downloads.

## Development and tests

Use macOS with Xcode Command Line Tools, Node.js 26, pnpm 11.5.2 and Rust 1.96.0. The app uses Tauri 2, React 19, Tailwind CSS 4 and SQLite.

```zsh
pnpm install --frozen-lockfile
pnpm tauri dev
```

Run these checks from the repository root in a separate terminal.

```zsh
pnpm test
(cd src-tauri && cargo test --locked)
cargo install cargo-audit --locked
scripts/ci.sh
```

For a universal build, install both targets with `rustup target add aarch64-apple-darwin x86_64-apple-darwin`. See [contributing](CONTRIBUTING.md), [release verification](docs/RELEASE.md), [changelog](CHANGELOG.md) and [audit findings](REMEDIATION_PLAN.md).

## Not yet available

Planned features include a screen gradient scanner, automatic Ramer-Douglas-Peucker stop simplification, a full JSON backup and window title capture. Color names come from a small built-in list. Full-screen capture using Screen Recording is outside the current feature set.

## Reporting a problem

[Open an issue](https://github.com/vignarajj/ColorDesk/issues) with the app and macOS versions, steps to reproduce and expected behavior. Follow [SECURITY.md](SECURITY.md) for sensitive reports.

The log is at `~/Library/Logs/com.vignarajj.colordeskmanager/colordesk-manager.log`. In extraction logs, nothing you typed is written as raw input, but website hostnames may appear. Review logs before sharing and keep databases and backups private.

## License

ColorDesk Manager is released under the [MIT License](LICENSE). Copyright © 2026 Vignaraj RR (vignarajj).

You may use, modify and distribute the code, including commercially. Keep the copyright and permission notices with copies or substantial portions of the software. Third-party dependencies retain their own licenses. Distribution builds include a generated `NOTICES.txt`.
