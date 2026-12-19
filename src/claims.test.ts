import { describe, expect, it } from "vitest";
import { isExecutable, listFrontendSources, readRepoFile, repoFileExists } from "./test-support/repo.mjs";

// These checks keep the documentation and the code honest with each other (CBA-011): a feature
// named in the README or the UI must have a code path, or be marked as not yet available.

const readme = readRepoFile("README.md");

describe("every backend command is used by the app", () => {
  const lib = readRepoFile("src-tauri/src/lib.rs");
  const handlerList = /generate_handler!\[([^\]]*)\]/.exec(lib)?.[1] ?? "";
  const commands = handlerList
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  const frontend = listFrontendSources().map((path) => readRepoFile(path)).join("\n");

  it("finds the registered commands", () => {
    expect(commands.length).toBeGreaterThan(5);
  });

  it.each(commands)("%s is called from the front end", (command) => {
    expect(frontend, `${command} is registered but nothing invokes it`).toContain(`"${command}"`);
  });
});

describe("the UI does not name features that do not exist", () => {
  it("calls the gradient tool what it is", () => {
    const picker = readRepoFile("src/components/PickerView.tsx");
    expect(picker).not.toMatch(/Vector-Line|Gradient Scanner/);
    expect(picker).toContain("Gradient Builder");
  });

  it("offers no SearXNG provider", () => {
    expect(readRepoFile("src/components/SettingsView.tsx")).not.toMatch(/searxng/i);
  });
});

describe("the README separates what exists from what is planned", () => {
  const notYet = readme.slice(readme.indexOf("## Not yet available"));

  it("has a Not yet available section", () => {
    expect(readme).toContain("## Not yet available");
  });

  it.each([
    ["the screen-reading gradient scanner", /gradient scanner/i],
    ["the Ramer-Douglas-Peucker stop simplifier", /Ramer-Douglas-Peucker/],
    ["a full JSON backup of the app", /JSON backup/i],
    ["window-title context for picked colors", /window title/i],
    ["a large color-name list", /color names/i],
    ["Screen Recording permission", /Screen Recording/],
  ])("lists %s as not yet available", (_what, pattern) => {
    expect(notYet).toMatch(pattern);
  });

  it("does not describe unwired code as a feature", () => {
    const features = readme.slice(readme.indexOf("## Features"), readme.indexOf("## Local Ollama Setup"));
    expect(features).not.toMatch(/Ramer-Douglas-Peucker Engine/);
    expect(features).not.toMatch(/30,000|30k/);
  });
});

describe("the product is called ColorDesk Manager and lives at vignarajj/ColorDesk", () => {
  const visible = [
    "README.md",
    "scripts/colordesk-manager.rb.in",
    "src-tauri/capabilities/default.json",
    "src-tauri/src/ai/extractor.rs",
    "src/components/SwatchesView.tsx",
  ];

  it.each(visible)("%s does not use the old name", (file) => {
    expect(readRepoFile(file)).not.toMatch(/ColorManager|Color Manager/);
  });

  it("turns off the web view's Reload and Inspect Element menu at start-up", () => {
    expect(readRepoFile("src/main.tsx")).toContain("suppressNativeContextMenu(document);");
  });

  it("sends the new name and the app's own version as the user agent, and the README says so", () => {
    const extractor = readRepoFile("src-tauri/src/ai/extractor.rs");
    expect(extractor).toContain('concat!("ColorDeskManager/", env!("CARGO_PKG_VERSION"))');
    // A literal version here would go stale at the next release, which scripts/release.sh cannot fix.
    expect(extractor).not.toMatch(/"ColorDeskManager\/\d/);
    expect(readme).toContain("ColorDeskManager/");
  });

  it("names the default PNG after the product", () => {
    expect(readRepoFile("src/components/SwatchesView.tsx")).toContain('"colordesk-palette.png"');
    expect(readRepoFile("src-tauri/src/lib.rs")).toContain('"colordesk-palette"');
    expect(readme).toContain("colordesk-palette.png");
  });

  it("points every repository reference at ColorDesk", () => {
    for (const file of ["package.json", "src-tauri/Cargo.toml", "scripts/colordesk-manager.rb.in", "README.md"]) {
      const text = readRepoFile(file);
      expect(text, file).toContain("vignarajj/ColorDesk");
      expect(text, file).not.toContain("color-manager");
    }
  });

  it("names the program itself after the product, so the process is not called color-manager", () => {
    const cargo = readRepoFile("src-tauri/Cargo.toml");
    expect(cargo).toContain('name = "colordesk-manager"');
    expect(cargo).toContain('name = "colordesk_manager_lib"');
    expect(readRepoFile("src-tauri/src/main.rs")).toContain("colordesk_manager_lib::run()");
  });

  it("installs the cask by its new token", () => {
    expect(readRepoFile("scripts/colordesk-manager.rb.in")).toMatch(/^cask "colordesk-manager" do/);
    expect(readme).toContain("brew install --cask vignarajj/colordesk/colordesk-manager");
    expect(readme).toContain("scripts/colordesk-manager.rb.in");
  });

  // Renaming the database file would leave every existing user's data behind, so it stays.
  it("keeps the database file name, which holds users' data", () => {
    expect(readRepoFile("src/lib/db.ts")).toContain("sqlite:colormanager.db");
    expect(readRepoFile("src-tauri/src/lib.rs")).toContain("sqlite:colormanager.db");
    expect(readRepoFile("src/lib/repair.ts")).toContain("colormanager.db.bak-");
    expect(readRepoFile("src-tauri/tauri.conf.json")).toContain('"identifier": "com.vignarajj.colordeskmanager"');
  });
});

describe("the Content Security Policy cannot quietly be weakened", () => {
  const config = JSON.parse(readRepoFile("src-tauri/tauri.conf.json")) as {
    app: { security: { csp: Record<string, string | string[]> | null; devCsp: Record<string, string | string[]> | null } };
  };
  const list = (value: string | string[] | undefined) => (Array.isArray(value) ? value : value ? [value] : []);

  it("sets a policy for release and for development", () => {
    expect(config.app.security.csp).not.toBeNull();
    expect(config.app.security.devCsp).not.toBeNull();
  });

  it("allows scripts only from the app itself in a release build", () => {
    const csp = config.app.security.csp!;
    expect(list(csp["default-src"])).toEqual(["'self'"]);
    expect(list(csp["script-src"])).toEqual(["'self'"]);
    expect(list(csp["object-src"])).toEqual(["'none'"]);
  });

  it("never allows eval or a wildcard anywhere", () => {
    for (const policy of [config.app.security.csp!, config.app.security.devCsp!]) {
      for (const [directive, value] of Object.entries(policy)) {
        const sources = list(value);
        expect(sources, directive).not.toContain("'unsafe-eval'");
        expect(sources, directive).not.toContain("*");
        expect(sources.some((source) => /^https?:$/.test(source) || source === "data:"), directive).toBe(false);
      }
    }
  });

  it("limits connections to the app, its IPC channel, and (in development) the Vite server", () => {
    expect(list(config.app.security.csp!["connect-src"])).toEqual(["'self'", "ipc:", "http://ipc.localhost"]);
    const dev = list(config.app.security.devCsp!["connect-src"]);
    expect(dev).toEqual(expect.arrayContaining(["ws://localhost:1420", "http://localhost:1420"]));
    expect(dev.filter((source) => /^https?:\/\//.test(source) && !source.includes("localhost"))).toEqual([]);
  });
});

describe("continuous integration is one script, run the same way everywhere", () => {
  const script = () => readRepoFile("scripts/ci.sh");
  const workflow = () => readRepoFile(".github/workflows/ci.yml");

  it("has an executable script that stops at the first failure", () => {
    expect(repoFileExists("scripts/ci.sh")).toBe(true);
    expect(isExecutable("scripts/ci.sh")).toBe(true);
    expect(script()).toMatch(/^#!\/usr\/bin\/env bash/);
    expect(script()).toContain("set -euo pipefail");
  });

  it.each([
    "pnpm install --frozen-lockfile",
    "tsc --noEmit",
    "pnpm test",
    "pnpm build",
    "cargo fmt --check",
    "cargo clippy --all-targets --locked -- -D warnings",
    "cargo test --locked",
    "pnpm audit",
    "cargo audit",
  ])("the script runs %s", (command) => {
    expect(script()).toContain(command);
  });

  it("is what the workflow runs, and the workflow checks nothing on its own", () => {
    // An actual step, not just the name appearing in a comment.
    expect(workflow()).toMatch(/^\s+run:\s*scripts\/ci\.sh\s*$/m);
    for (const duplicated of ["vitest", "cargo test", "cargo clippy", "tsc "]) {
      expect(workflow(), duplicated).not.toContain(duplicated);
    }
  });

  it("pins every action to a full commit, and never floats the runner", () => {
    const uses = [...workflow().matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)/gm)].map((m) => m[1]);
    expect(uses.length).toBeGreaterThan(2);
    for (const action of uses) expect(action, action).toMatch(/@[0-9a-f]{40}$/);
    expect(workflow()).not.toMatch(/-latest/);
    expect(workflow()).toMatch(/runs-on:\s*macos-\d+/);
  });

  it("gives the workflow read-only access and never runs untrusted pull request code with secrets", () => {
    expect(workflow()).toMatch(/permissions:\s*\n\s+contents:\s*read/);
    expect(workflow()).not.toContain("pull_request_target");
  });

  it("builds the slow universal app only when asked", () => {
    expect(workflow()).toMatch(/workflow_dispatch/);
    expect(workflow()).toMatch(/if:\s*github\.event_name\s*==\s*'workflow_dispatch'/);
  });

  it("pins the package manager and the Rust toolchain", () => {
    expect(readRepoFile("package.json")).toMatch(/"packageManager":\s*"pnpm@\d+\.\d+\.\d+"/);
    const toolchain = readRepoFile("rust-toolchain.toml");
    expect(toolchain).toMatch(/channel\s*=\s*"\d+\.\d+\.\d+"/);
    expect(toolchain).toContain("clippy");
    expect(toolchain).toContain("rustfmt");
  });

  it("explains every advisory it lets through, and points at the issue that will remove it", () => {
    const rust = readRepoFile("src-tauri/.cargo/audit.toml");
    const ids = [...rust.matchAll(/"(RUSTSEC-\d{4}-\d{4})"/g)].map((m) => m[1]);
    expect(ids).toEqual([]);
    for (const id of ids) {
      const line = rust.split("\n").find((l) => l.includes(id))!;
      expect(line, id).toMatch(/#.*CBA-009/);
    }
    const pnpm = readRepoFile("pnpm-workspace.yaml");
    for (const id of [...pnpm.matchAll(/(GHSA-[0-9a-z-]+)/gi)].map((m) => m[1])) {
      expect(pnpm.split("\n").find((l) => l.includes(id)), id).toMatch(/#.*CBA-029/);
    }
  });
});

describe("the project's documents are in place", () => {
  const adrs = [
    "0001-distribute-unsigned-for-0-1-1.md",
    "0002-local-first-search-is-opt-in.md",
    "0003-defer-unbuilt-features-and-say-so.md",
    "0004-accept-the-bundled-sqlite-advisory.md",
    "0005-keep-the-database-name-after-renaming-the-app.md",
    "0006-fetch-only-addresses-we-checked-and-bypass-proxies.md",
    "0007-log-failures-locally-without-user-text.md",
    "0008-retire-sqlite-exception.md",
  ];

  it("has an MIT license for the right year and holder", () => {
    const license = readRepoFile("LICENSE");
    expect(license).toMatch(/^MIT License/);
    expect(license).toContain("Copyright (c) 2026 Vignaraj RR (vignarajj)");
    expect(readRepoFile("package.json")).toContain('"license": "MIT"');
  });

  it("keeps a changelog with an Unreleased section", () => {
    expect(readRepoFile("CHANGELOG.md")).toContain("## [Unreleased]");
  });

  it.each(adrs)("%s is indexed, accepted, and has the sections that make it useful", (file) => {
    expect(readRepoFile("docs/adr/README.md")).toContain(file);
    const adr = readRepoFile(`docs/adr/${file}`);
    expect(adr).toMatch(/\*\*Status:\*\* Accepted/);
    for (const heading of ["## Context", "## Decision", "## Options Considered", "## Consequences", "## Revisit When"]) {
      expect(adr, heading).toContain(heading);
    }
    expect(adr).toMatch(/rejected/i);
  });

  it("tracks the retirement of the SQLite advisory exception", () => {
    expect(readRepoFile("src-tauri/.cargo/audit.toml")).toContain("docs/adr/0004");
  });

  it("tells people how to report a problem and what permissions the app uses", () => {
    const readme = readRepoFile("README.md");
    expect(readme).toContain("## Reporting a problem");
    expect(readme).toContain("## Permissions");
  });

  it("says where the log is, and that it holds no typed text, in the README", () => {
    const readme = readRepoFile("README.md");
    expect(readme).toContain("~/Library/Logs/com.vignarajj.colordeskmanager/colordesk-manager.log");
    expect(readme).toMatch(/nothing you typed is written/);
    // The log folder and file name are set in Rust from the same identifier.
    expect(readRepoFile("src-tauri/tauri.conf.json")).toContain("com.vignarajj.colordeskmanager");
    expect(readRepoFile("src-tauri/src/lib.rs")).toContain('"colordesk-manager"');
  });
});

describe("the interface respects accessibility settings", () => {
  const css = () => readRepoFile("src/index.css");

  it("asks the system whether to reduce motion, in the animations and in the styles", () => {
    expect(readRepoFile("src/App.tsx")).toMatch(/<MotionConfig reducedMotion="user">/);
    expect(css()).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
  });

  it("shows where the keyboard focus is, even on controls that hide the default outline", () => {
    expect(css()).toMatch(/:focus-visible/);
    expect(css()).toMatch(/outline:\s*2px solid/);
  });
});

describe("repository hygiene", () => {
  it("keeps application manifests in sync independently of the last packaged cask", () => {
    const pick = (text: string, pattern: RegExp) => pattern.exec(text)?.[1];
    const versions = {
      "package.json": pick(readRepoFile("package.json"), /"version":\s*"([^"]+)"/),
      "Cargo.toml": pick(readRepoFile("src-tauri/Cargo.toml"), /^version\s*=\s*"([^"]+)"/m),
      "Cargo.lock": pick(readRepoFile("src-tauri/Cargo.lock"), /name = "colordesk-manager"\nversion = "([^"]+)"/),
      "tauri.conf.json": pick(readRepoFile("src-tauri/tauri.conf.json"), /"version":\s*"([^"]+)"/),
    };
    for (const [file, version] of Object.entries(versions)) expect(version, file).toMatch(/^\d+\.\d+\.\d+$/);
    expect(new Set(Object.values(versions)).size, JSON.stringify(versions)).toBe(1);
  });

  it("does not track files the build generates", () => {
    const ignore = readRepoFile(".gitignore");
    for (const generated of ["node_modules/", "dist/", "src-tauri/target/", "src-tauri/gen/schemas/", ".DS_Store"]) {
      expect(ignore, generated).toContain(generated);
    }
  });
});

describe("a rendering crash always has a way back", () => {
  it("wraps the whole app, and each view, in an error boundary", () => {
    expect(readRepoFile("src/main.tsx")).toMatch(/<ErrorBoundary scope="app">\s*<App \/>/);
    expect(readRepoFile("src/App.tsx")).toMatch(/<ErrorBoundary scope="view" resetKey=\{activeTab\}>/);
  });
});

describe("the release is one script and a complete cask", () => {
  const cask = () => readRepoFile("scripts/colordesk-manager.rb.in");
  const script = () => readRepoFile("scripts/release.sh") + readRepoFile("scripts/package.sh");

  it("has an executable release script that stops at the first failure", () => {
    expect(isExecutable("scripts/release.sh")).toBe(true);
    expect(script()).toMatch(/^#!\/usr\/bin\/env bash/);
    expect(script()).toContain("set -euo pipefail");
  });

  it("sets the version everywhere it lives, from one argument", () => {
    for (const file of ["package.json", "src-tauri/Cargo.toml", "src-tauri/tauri.conf.json", "scripts/colordesk-manager.rb.in", "Cargo.lock"]) {
      expect(script(), file).toContain(file);
    }
    expect(script()).toContain("scripts/ci.sh");
    expect(script()).toContain("universal-apple-darwin");
    expect(script()).toContain("shasum -a 256");
  });

  it("never tags, commits or publishes", () => {
    expect(script()).not.toMatch(/git (tag|commit|push)|gh release|gh api/);
  });

  it("says what the cask is, who it needs, and how to remove it", () => {
    expect(cask()).not.toMatch(/xattr|postflight|system_command/);
    expect(cask()).toContain('sha256 "@SHA256@"');
    expect(cask()).toContain('version "@VERSION@"');
    expect(cask()).toContain('name "ColorDesk Manager"');
    expect(cask()).toMatch(/depends_on macos: :ventura/);
    expect(cask()).toMatch(/caveats/);
    expect(cask()).toMatch(/not signed or notarized/);
    expect(cask()).toMatch(/zap trash:/);
  });

  it("removes exactly the folders the app creates, named after its identifier", () => {
    const identifier = /"identifier":\s*"([^"]+)"/.exec(readRepoFile("src-tauri/tauri.conf.json"))![1];
    for (const folder of [
      `~/Library/Application Support/${identifier}`,
      `~/Library/Caches/${identifier}`,
      `~/Library/WebKit/${identifier}`,
      `~/Library/Logs/${identifier}`,
    ]) {
      expect(cask(), folder).toContain(folder);
    }
  });
});

describe("buttons stay readable when hovered in the dark theme", () => {
  // A light hover background (white, slate, black tints) with no dark-theme hover turns a dark-theme
  // button white under light text, or darkens it where it should lighten.
  const lightHover = /(?<![:\w-])hover:bg-(?:white|slate-\d+|black\/\d+)(?![\w/])/;
  const offenders = listFrontendSources()
    .filter((path) => path.endsWith(".tsx") && !path.includes(".test."))
    .flatMap((path) =>
      readRepoFile(path)
        .split("\n")
        .map((line, index) => ({ path, line: index + 1, text: line }))
        .filter(({ text }) => /className=/.test(text) && lightHover.test(text) && /dark:bg-/.test(text) && !/dark:hover:bg-/.test(text))
        .map(({ path, line }) => `${path}:${line}`)
    );

  it("gives every light hover background a dark-theme hover background", () => {
    expect(offenders).toEqual([]);
  });
});

describe("text fields do not suggest, capitalize or correct what is typed", () => {
  // A URL, a hex code or a host typed into a web view gets "Http" and spelling suggestions unless this is off.
  const fields = listFrontendSources()
    .filter((path) => path.endsWith(".tsx"))
    .flatMap((path) =>
      [...readRepoFile(path).matchAll(/<(input|textarea)\b[\s\S]*?\/>/g)].map((m) => ({ path, tag: m[0] }))
    )
    .filter(({ tag }) => !/type="(color|checkbox|radio|range)"/.test(tag));

  it("finds the text fields", () => {
    expect(fields.length).toBeGreaterThan(4);
  });

  it("spreads the shared plain-text attributes on every one of them", () => {
    const missing = fields.filter(({ tag }) => !tag.includes("{...plainTextField}")).map(({ path, tag }) => `${path}: ${tag.slice(0, 60)}`);
    expect(missing).toEqual([]);
  });
});

describe("the README's two-minute try-it example", () => {
  it("shows the CSS that the extractor's test proves gives all four roles without Ollama", () => {
    expect(readme).toContain(
      ":root { --bg: #0b0d12; --card: #141821; --primary: #5e6ad2; --accent: #18b394; }"
    );
  });
});
