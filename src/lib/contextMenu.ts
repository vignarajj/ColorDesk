const TEXT_INPUT_TYPES = new Set(["", "text", "search", "url", "email", "tel", "password", "number"]);

/** True where the person can type, so the system menu's Cut, Copy and Paste are worth keeping. */
function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const field = target.closest("input, textarea, [contenteditable]");
  if (!field) return false;
  if (field instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has(field.type);
  if (field instanceof HTMLTextAreaElement) return true;
  return field.getAttribute("contenteditable")?.toLowerCase() !== "false";
}

/**
 * The web view's own right-click menu offers "Reload" and "Inspect Element", which do not belong in a
 * menu-bar popover (Reload would reload the whole window). This cancels it everywhere except on text
 * fields. Returns a function that removes the listener.
 */
export function suppressNativeContextMenu(root: Document): () => void {
  const onContextMenu = (event: MouseEvent) => {
    if (!isTextEntry(event.target)) event.preventDefault();
  };
  root.addEventListener("contextmenu", onContextMenu);
  return () => root.removeEventListener("contextmenu", onContextMenu);
}
