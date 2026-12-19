import { useState } from "react";
import type { ReportError } from "./useSettings";

/**
 * Whether the window is pinned: it stays in front when focus moves elsewhere and can be dragged by its
 * header. The native side is told first, so the button never shows a state the window is not in.
 */
export function usePinnedWindow(reportError: ReportError) {
  const [pinned, setPinned] = useState(false);

  const togglePinned = async () => {
    const next = !pinned;
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("set_popover_pinned", { pinned: next });
    } catch (err) {
      reportError("pin the window", err);
      return;
    }
    setPinned(next);
  };

  return { pinned, togglePinned };
}
