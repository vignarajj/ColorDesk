import { logFromUi } from "./log";

/** Copies text, and says whether it worked, so a caller never reports "Copied" for a failed copy. */
export async function copyTextReliable(text: string): Promise<boolean> {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("copy_to_clipboard", { text });
    return true;
  } catch {
    // The app's own copy failed (the backend logs why) or there is no backend: try the web clipboard.
  }
  try {
    if (!navigator.clipboard) throw new Error("The clipboard is not available");
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    await logFromUi("warn", "copy", err);
    return false;
  }
}
