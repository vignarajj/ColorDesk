import { useEffect, useState } from "react";

export type ThemeMode = "system" | "light" | "dark";

/**
 * The appearance mode: the saved choice, whether the system is dark, the resulting `isDark`, and the
 * native window's theme. `persist` saves the choice (see useSettings).
 */
export function useTheme(persist: (key: string, value: string) => void) {
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [systemDark, setSystemDark] = useState<boolean>(true);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(mq.matches);
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        await invoke("set_window_theme", { mode: theme });
      } catch {
        // Non-Tauri env
      }
    })();
  }, [theme]);

  const isDark = theme === "dark" || (theme === "system" && systemDark);

  // The next mode is worked out first and then both set and saved: saving from inside a state
  // updater would run the save again whenever React runs the updater twice.
  const cycleTheme = () => {
    const next: ThemeMode = theme === "system" ? "light" : theme === "light" ? "dark" : "system";
    setTheme(next);
    persist("theme", next);
  };

  /** Applies the saved choice, if it is one of the three modes. */
  const applySaved = (saved: Record<string, string>) => {
    if (saved.theme === "system" || saved.theme === "light" || saved.theme === "dark") {
      setTheme(saved.theme);
    }
  };

  return { theme, isDark, cycleTheme, applySaved };
}
