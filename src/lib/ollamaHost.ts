export interface OllamaHostCheck {
  /** The host cannot be used. Mirrors the backend's `validate_ollama_host`. */
  error?: string;
  /** The host is usable but is not this computer. */
  warning?: string;
}

function isThisComputer(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    /^127(\.\d{1,3}){3}$/.test(hostname) ||
    hostname === "[::1]"
  );
}

/**
 * Checks the Ollama host typed in Settings. The backend enforces the same rules before it sends
 * anything; this only lets the user see the problem. A host on another machine is allowed, but
 * it receives the text collected from websites, so it gets a warning.
 */
export function checkOllamaHost(raw: string): OllamaHostCheck {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { error: "That isn't a valid URL. Use a form like http://localhost:11434." };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { error: "The host must start with http:// or https://." };
  }
  if (url.username || url.password) {
    return { error: "The host must not contain a username or password." };
  }
  if (url.search || url.hash) {
    return { error: "The host must be just a scheme, host and port." };
  }
  if (!isThisComputer(url.hostname)) {
    return {
      warning:
        "This host is not on this computer. Palette requests, including text collected from websites, will be sent to it.",
    };
  }
  return {};
}
