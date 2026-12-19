// Test double for @tauri-apps/api/core's invoke. Only the color commands are implemented; every
// other command rejects, as it does outside the desktop app, so callers use their fallbacks.
// The values are placeholders derived from the hex; real conversion is tested in Rust.

type Handler = (args: Record<string, unknown>) => unknown;

const handlers = new Map<string, Handler>();

export function setInvokeHandler(command: string, handler: Handler) {
  handlers.set(command, handler);
}

export function resetInvokeHandlers() {
  handlers.clear();
}

function fakeColorInfo(hex: string) {
  if (!/^#?[0-9a-fA-F]{6}$/.test(hex)) throw new Error(`Invalid hex color: ${hex}`);
  const normalized = `#${hex.replace("#", "").toUpperCase()}`;
  return {
    hex: normalized,
    oklch: [50, 0.1, 100],
    oklchCss: `oklch(for ${normalized})`,
    displayP3: [0.5, 0.5, 0.5],
    displayP3Css: `color(display-p3 for ${normalized})`,
  };
}

export async function fakeInvoke(command: string, args: Record<string, unknown> = {}) {
  const override = handlers.get(command);
  if (override) return override(args);

  // The desktop app's clipboard and log take what they are given; tests that care override these.
  if (command === "copy_to_clipboard" || command === "log_from_ui") return undefined;
  if (command === "color_info") return fakeColorInfo(String(args.hex));
  if (command === "color_info_batch") {
    return (args.hexes as string[]).map((hex) => {
      try {
        return { hex, info: fakeColorInfo(hex) };
      } catch (err) {
        return { hex, error: (err as Error).message };
      }
    });
  }
  throw new Error(`invoke("${command}") is not available in tests`);
}
