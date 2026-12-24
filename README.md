# ColorDesk

Turn a screenshot into a palette, check how it reads on a real interface and use the same colours in Figma and code.

**[Open the web studio](https://vignaraj.dev/ColorDesk/)** · [Get the Mac app](https://vignaraj.dev/ColorDesk/mac.html) · [Product Hunt](https://www.producthunt.com/products/colordesk-manager) · [MIT licence](LICENSE)

[![ColorDesk web studio with five sunset colours, a live card preview and CSS variables](docs/images/web-studio.png)](https://vignaraj.dev/ColorDesk/)

## Try the web studio

1. **Start with an image.** Drop or paste a screenshot, or choose **From image**. Click the image to sample extra pixels, then select **Use colors**. You can also import CSS variables, hex colours or DTCG JSON.
2. **Refine the palette.** Lock colours you want to keep before shuffling. Try a harmony or build a linear, radial or conic gradient.
3. **Check the result.** Switch between a card, form and dashboard. Preview light and dark themes, then use **Contrast** to check a text and background pair against WCAG AA.
4. **Take it into your project.** Copy CSS, Tailwind v4, Flutter, SwiftUI or Jetpack Compose code. Use **Export** for a PNG palette sheet or Figma JSON.

| Preview a dark theme and export Figma tokens | Check text contrast on a dashboard palette |
| --- | --- |
| [![Dark card preview and DTCG colour values](docs/images/web-figma.png)](docs/images/web-figma.png) | [![Dashboard and WCAG AA contrast results](docs/images/web-contrast.png)](docs/images/web-contrast.png) |

### Name and mix colours

Swatches get descriptive names automatically. Open a swatch to rename it, or clear the name to restore automatic naming. Custom names stay attached when you edit a colour.

In **Mix & gradient**, choose two swatches and move **Center mix** to adjust their proportions. Try sRGB for a direct channel blend or OKLab for a perceptual blend. Click the result to copy its hex value, or **Add mix** to put it in the palette. Switch to **Full palette** to use every swatch. **Copy CSS** copies the linear, radial or conic gradient shown in the preview.

[![A two-colour blend with a named midpoint and CSS gradient controls](docs/images/web-mixer.png)](docs/images/web-mixer.png)

**Figma workflow.** Export the palette, light theme or dark theme as a DTCG JSON file. Import the file into Figma Variables. The studio accepts 2–12 opaque sRGB colours without aliases. This is a file exchange. Changes do not sync automatically.

**Privacy and storage.** The web studio processes images on your device. Saved palettes stay in the current browser and clearing site data removes them. Share links include colour names and values, so anyone with the link can read them. After the first successful load and cache setup, you can reopen the studio offline.

## ColorDesk Manager for macOS

Pick a color anywhere on your Mac, preview it on buttons and cards, then copy the palette into CSS, Tailwind, SwiftUI or Flutter. ColorDesk lives in the menu bar and keeps your swatches on your Mac.

**[v0.2.5](https://github.com/vignarajj/ColorDesk/releases/tag/v0.2.5)** · macOS 13+ · Apple silicon and Intel · [MIT license](LICENSE)

[Mac website](https://vignaraj.dev/ColorDesk/mac.html) · [Install](#installation) · [Screenshots](#screenshots) · [Try it](#try-it-in-two-minutes) · [Privacy](#privacy) · [Developer setup](#development-and-tests) · [User guide](docs/GUIDE.md)

| Pick a color and build a gradient | Preview the palette in dark mode |
| --- | --- |
| [![Picker with a three-stop teal gradient and copy controls](docs/images/picker.jpg)](docs/images/picker.jpg) | [![Dark Sandbox with buttons and status labels](docs/images/sandbox-dark.png)](docs/images/sandbox-dark.png) |

## Installation

### Homebrew tap

Install from the project’s custom tap. If you already installed the DMG, quit ColorDesk first. If Homebrew reports an existing app, move the app bundle out of Applications before retrying. Keep your data and backups.

Review the [cask](Casks/colordesk-manager.rb) before installing. If Homebrew requires trust, the middle command grants it only to ColorDesk Manager. Skip that line on older Homebrew versions without `brew trust`.

```zsh
brew tap vignarajj/colordesk https://github.com/vignarajj/ColorDesk
brew trust --cask vignarajj/colordesk/colordesk-manager
brew install --cask vignarajj/colordesk/colordesk-manager
```

The distribution build is unsigned and unnotarized. macOS may block the first launch. Review [Apple’s guidance](https://support.apple.com/en-us/102445) and verify the download before opening it. Stop if macOS reports damage or malware.

Quit ColorDesk before upgrading. A regular Homebrew uninstall keeps your data. **Using `--zap` deletes local data and backups.**

### Download the DMG

Open the [v0.2.5 release](https://github.com/vignarajj/ColorDesk/releases/tag/v0.2.5) and download the universal DMG and `SHA256SUMS` into the same folder. Run `shasum -a 256 -c SHA256SUMS` in that folder. If the DMG reports `OK`, open it and drag ColorDesk Manager into Applications.

### First launch

Open **ColorDesk Manager** from Applications or run `open -a "ColorDesk Manager"`.

Look for the icon in the **menu bar**. ColorDesk has no Dock icon. Press **⌘⇧C** to open or hide the panel. Pin it to keep it visible while switching apps. Right-click the menu bar icon to quit.

If the shortcut is already in use, click the menu bar icon instead. The **×** button hides the panel. Use **Keep in front** to drag the panel beside your editor.

<details>
<summary>Check, upgrade or uninstall a Homebrew installation</summary>

Run the first command to check the installed version. Quit ColorDesk before upgrading.

```zsh
brew list --cask --versions colordesk-manager
brew upgrade --cask vignarajj/colordesk/colordesk-manager
```

To remove the app and keep your saved data, run `brew uninstall --cask vignarajj/colordesk/colordesk-manager`.

</details>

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

## Screenshots

Select any image to enlarge it. The Picker, AI Extract and Swatches examples are from v0.2.0. The Sandbox and Settings views show the v0.2.5 interface.

### From CSS to reusable swatches

| AI Extract | Swatches |
| --- | --- |
| [![Pasted CSS mapped to Surface, Card, Primary and Accent](docs/images/ai-extract.jpg)](docs/images/ai-extract.jpg) | [![Saved colors with search and five export formats](docs/images/swatches-export.jpg)](docs/images/swatches-export.jpg) |
| Check the source badge. **Template** saves the result and its rationale. **Export** adds colors to Swatches. | Search by name, HEX or source app. **Copy matches** includes results across all pages. |

### Preview a theme and check readability

| Light theme | Text contrast |
| --- | --- |
| [![Light Sandbox with color roles, buttons and a sample card](docs/images/sandbox-light.png)](docs/images/sandbox-light.png) | [![Text on a white card passes the contrast check at 17.85 to 1](docs/images/contrast-check.png)](docs/images/contrast-check.png) |
| Light and Dark share Primary, Secondary and Accent. Adjust Surface, Card and Text separately for each mode. | Scroll down to check Text against Card. The example passes at **17.85:1**. Other elements need separate checks. |

**Generate Dark Twin** replaces any edits to the dark theme. Save your theme first if you want to keep those changes.

### Choose an export format

| Destination | Select in Swatches | Output |
| --- | --- | --- |
| Web | CSS Variables | CSS custom properties |
| Tailwind CSS v4 | Tailwind v4 | An `@theme` block |
| iOS or macOS | SwiftUI | A Swift `Color` extension |
| Flutter | Flutter | Dart `Color` constants |
| Design tools | W3C JSON | Design tokens in JSON |
| Design review | PNG Card | A palette image in Downloads |

To bring colors back in, choose **Swatches → Import** and paste CSS variables, Tailwind v4 tokens, W3C JSON or a list of HEX colors. Existing colors are skipped. Importing HEX with alpha drops the alpha channel.

## Local Ollama Setup

<details>
<summary>View connection, model and web search settings</summary>

<img src="docs/images/settings.png" width="420" alt="Settings with the local Ollama address, model selector and Offline-Only Mode">

</details>

Ollama is optional. With Ollama running, pull a model in Terminal.

```zsh
ollama pull qwen2.5:7b
```

In **Settings**, connect to `http://localhost:11434`, click **Reconnect** and select the model. When Ollama is unavailable, extraction can use fixed rules if it finds at least two distinct colors. Check the result badge before relying on a palette. A model can answer from memory.

## Privacy

Color picking, local history, gradients, contrast checks and exports work offline. Swatches, themes, templates and settings live in SQLite on your Mac.

- ColorDesk checks the configured Ollama host at startup and when reconnecting. A remote host receives your extraction input and collected page text.
- Entering a website and pressing **Extract** contacts that site. The user agent starts with `ColorDeskManager/` followed by the app version.
- Web search is off by default. Enabling DuckDuckGo grounding can send the brand or URL to DuckDuckGo.

See the [guide](docs/GUIDE.md) for fetch restrictions, keyboard controls, backup and recovery. Only restore trusted databases. See the [SQLite upgrade decision](docs/adr/0008-retire-sqlite-exception.md).

## Permissions

ColorDesk uses the native macOS color sampler and registers a global shortcut. The app does not request Screen Recording, Accessibility or Input Monitoring. Copy actions write to the clipboard. PNG export writes to Downloads.

## Development and tests

### Web studio

After installing dependencies, run `node web/build.mjs` from the repository root. Serve `docs/` on localhost to test the production build and offline caching. Publish the generated index, service worker and matching assets together. The web source lives in `web/` and shares colour calculations and exporters with `src/lib/`.

### Mac application

The release script generates the [published Homebrew cask](Casks/colordesk-manager.rb) from the [cask template](scripts/colordesk-manager.rb.in) and the packaged DMG checksum.

Use macOS with Xcode Command Line Tools, Node.js 26, pnpm 11.5.2 and Rust 1.96.0. The app uses Tauri 2, React 19, Tailwind CSS 4 and SQLite.

```zsh
pnpm install --frozen-lockfile
pnpm tauri dev
```

### Build from source

Install the [development prerequisites](#development-and-tests) first.

```zsh
git clone https://github.com/vignarajj/ColorDesk.git
cd ColorDesk
pnpm install --frozen-lockfile
pnpm tauri build --bundles app
open "src-tauri/target/release/bundle/macos/ColorDesk Manager.app"
```

### Run tests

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
