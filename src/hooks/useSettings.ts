import { useEffect, useRef, useState } from "react";
import { loadSettings, saveSetting } from "../lib/db";

/** Reports a failed action to the user; `action` completes "Couldn't ...". */
export type ReportError = (action: string, err: unknown) => void;

// How long a setting must stay unchanged before it is written to the database.
const SETTINGS_SAVE_DELAY_MS = 400;

/**
 * Saved settings: writing them (once the user pauses, and in order), loading them at startup, and the
 * extractor's two choices, the search provider and the persona. Other settings belong to the part of
 * the app that uses them (the theme, the Ollama host and model) and are saved through `persistSetting`.
 */
export function useSettings(reportError: ReportError) {
  // Off until the user opts in: a search sends what they typed to a search engine.
  const [searchMode, setSearchMode] = useState("offline");
  const [persona, setPersona] = useState("poetic-minimalist");

  // A setting is saved once the user pauses, not on every keystroke, and each key's writes go in
  // order: unawaited per-keystroke writes could land out of order and keep a stale value.
  const pendingSettings = useRef(new Map<string, { value: string; timer: ReturnType<typeof setTimeout> }>());

  const writeSetting = (key: string, value: string) => {
    saveSetting(key, value).catch((err) => reportError("save settings", err));
  };

  const persistSetting = (key: string, value: string) => {
    const pending = pendingSettings.current.get(key);
    if (pending) clearTimeout(pending.timer);
    const timer = setTimeout(() => {
      pendingSettings.current.delete(key);
      writeSetting(key, value);
    }, SETTINGS_SAVE_DELAY_MS);
    pendingSettings.current.set(key, { value, timer });
  };

  const flushSettings = () => {
    for (const [key, pending] of pendingSettings.current) {
      clearTimeout(pending.timer);
      writeSetting(key, pending.value);
    }
    pendingSettings.current.clear();
  };

  // The popover hides without unmounting, so save what is pending when it goes out of view.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flushSettings();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      flushSettings();
    };
  }, []);

  /** Reads every saved setting. `loaded` is false (with nothing saved) when the database failed. */
  const loadSaved = async (): Promise<{ saved: Record<string, string>; loaded: boolean }> => {
    try {
      return { saved: await loadSettings(), loaded: true };
    } catch (err) {
      reportError("load saved settings (using defaults)", err);
      return { saved: {}, loaded: false };
    }
  };

  /** Applies the saved search provider and persona. */
  const applySaved = (saved: Record<string, string>) => {
    if (saved.searchMode) {
      if (saved.searchMode === "duckduckgo" || saved.searchMode === "offline") {
        setSearchMode(saved.searchMode);
      } else {
        // A provider that no longer exists (SearXNG was never implemented) means offline.
        setSearchMode("offline");
        persistSetting("searchMode", "offline");
      }
    }
    if (saved.persona) setPersona(saved.persona);
  };

  const changeSearchMode = (mode: string) => {
    setSearchMode(mode);
    persistSetting("searchMode", mode);
  };

  const changePersona = (next: string) => {
    setPersona(next);
    persistSetting("persona", next);
  };

  return { searchMode, persona, persistSetting, loadSaved, applySaved, changeSearchMode, changePersona };
}
