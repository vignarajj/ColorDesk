import { errorMessage } from "./errors";

export type LogLevel = "error" | "warn" | "info";

/**
 * Writes a failure to the app's log. The backend redacts the message (URLs become hosts, home folders
 * become ~) before writing it, so what is passed here must still not include text a person typed.
 * Never throws: outside the desktop app there is no log to write to, and a failure to log must not
 * become a second failure.
 */
export async function logFromUi(level: LogLevel, scope: string, detail: unknown): Promise<void> {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("log_from_ui", { level, scope, message: errorMessage(detail) });
  } catch {
    // Nothing more can be done about a failure to log.
  }
}
