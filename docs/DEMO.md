# Demo guide

A three-minute walk-through for a live demo or a recorded video, and answers to the questions a reviewer is likely to ask. Every step uses a control that exists in the app; the AI steps say what to expect with and without Ollama.

## Before you start

- Quit and relaunch the app so the window starts unpinned and on the Picker.
- For the AI part, start Ollama (`ollama serve`) with a model pulled (`ollama pull qwen2.5:7b`). The header's Ollama pill shows whether it is reachable.
- Have a colorful window open on screen to pick from (a website or a design file).
- Have the pasted-CSS example ready: `:root { --bg: #0b0d12; --card: #141821; --primary: #5e6ad2; --accent: #18b394; }`

## The three minutes

| Time | Do | Say |
|---|---|---|
| 0:00 | Click the menu bar icon. | "ColorDesk lives in the menu bar. One shortcut, `Cmd+Shift+C`, brings it up from any app." |
| 0:15 | **Picker:** press **Pick Loupe** and click a color in the other window. | "This is the system color sampler, so it reads wide-gamut Display-P3 colors. It named the color offline and saved it with the app I picked it from." |
| 0:45 | Drag the hue wheel, press **Save Gradient**, then open **Swatches**. | "Everything is saved to a local SQLite file. Nothing here uses the network." |
| 1:00 | Press the pin button in the header, then click another app. Drag the header. | "Pinned, the window stays in front and I can move it anywhere while I work." Press it again to unpin. |
| 1:15 | **AI Extract:** type a site's address and press **Extract**. | "A model on my own Mac reads the site's CSS and assigns brand roles. The badge says where the colors came from. If Ollama is off, it says so and falls back to labeled rules, never an invented palette." |
| 1:50 | Press **Sandbox** (bottom of the result). | "The palette goes straight into a live preview, on a Light side and a Dark side." |
| 2:10 | Read the **Text contrast** line, then press **Fix Contrast**. | "The card shows the WCAG text contrast ratio. Fix Contrast moves only the text color's lightness, by the smallest step that passes." |
| 2:30 | Press **Copy CSS**, or open **Swatches** and choose a format in the Import / Export hub. | "CSS variables, Tailwind v4, SwiftUI, Flutter, W3C design tokens, or a PNG card. Choose the format and paste it into code." |
| 2:50 | Show **Saved (n)** in the Sandbox. | "Themes are kept, both sides, so I can come back to them." |

If the AI step is slow, say "this runs on my own machine, so it takes a few seconds", or paste the CSS example instead. It gives a **Heuristic (Ollama unavailable)** result at once without Ollama, which is a good way to show the fallback.

## Questions a reviewer is likely to ask

**Where does my data go?** The app checks your configured Ollama host at startup and on reconnect. Extract fetches the site you enter and sends the extraction input and collected text to that host. Web search is off by default. See Privacy in the README.

**Do I need Ollama?** Only for the model's pick in AI Extract. Everything else works without it, and Extract still returns a labeled rule-based result when the source has at least two colors.

**Why is the app unsigned?** A signed and notarized build needs a paid Apple Developer account. The decision and its cost are recorded in [ADR-0001](adr/0001-distribute-unsigned-for-0-1-1.md). The README says how to open it the first time.

**What does Pass mean?** Normal text on the card reaches a WCAG 2.2 contrast ratio of at least 4.5:1. Check other components separately.

**How do I know it works?** CI runs eight checks on every push (format, types, frontend and Rust tests, build, clippy, and a dependency audit). The repository's `REMEDIATION_PLAN.md` records an audit and what was fixed, with the evidence for each item.

**What is not built?** The README lists it under "Not yet available": a pixel-line gradient scanner, automatic stop simplification, a full JSON backup, window-title context, a large color-name list, Ollama-assisted naming, and SearXNG search.

**Which platforms?** macOS 13 or later only. The sampler and the menu bar integration are macOS APIs.
