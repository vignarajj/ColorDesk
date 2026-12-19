import { RefreshCw } from "lucide-react";
import { checkOllamaHost } from "../lib/ollamaHost";
import { plainTextField } from "../lib/textInput";

interface SettingsViewProps {
  ollamaHost: string;
  onOllamaHostChange: (host: string) => void;
  ollamaConnected: boolean;
  availableModels: string[];
  selectedModel: string;
  onSelectedModelChange: (model: string) => void;
  searchMode: string;
  onSearchModeChange: (mode: string) => void;
  persona: string;
  onPersonaChange: (persona: string) => void;
  onPingOllama: () => Promise<void>;
}

export function SettingsView({
  ollamaHost,
  onOllamaHostChange,
  ollamaConnected,
  availableModels,
  selectedModel,
  onSelectedModelChange,
  searchMode,
  onSearchModeChange,
  persona,
  onPersonaChange,
  onPingOllama,
}: SettingsViewProps) {
  const hostCheck = checkOllamaHost(ollamaHost);
  const modelOptions =
    availableModels.length > 0
      ? availableModels
      : Array.from(new Set([selectedModel, "qwen2.5:7b", "llama3.2:3b"]));

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="rounded-xl border border-black/10 bg-black/[0.02] p-3 dark:border-white/10 dark:bg-white/[0.03]">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[10.5px] font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
            Ollama AI Settings
          </p>
          <button
            type="button"
            onClick={onPingOllama}
            className="flex items-center gap-1 rounded-md border border-black/10 bg-black/5 px-2 py-0.5 text-[10.5px] font-medium transition hover:bg-black/10 dark:border-white/10 dark:bg-white/8 dark:hover:bg-white/15"
          >
            <RefreshCw className="h-3 w-3" />
            {ollamaConnected ? "Connected" : "Reconnect"}
          </button>
        </div>

        <div className="space-y-2.5 text-xs">
          <label className="block">
            <span className="mb-1 block text-[11px] text-zinc-500 dark:text-zinc-400">
              Ollama Host URL
            </span>
            <input
              type="text"
              value={ollamaHost}
              onChange={(e) => onOllamaHostChange(e.target.value)}
              aria-invalid={hostCheck.error ? true : undefined}
              {...plainTextField}
              className="w-full rounded-lg border border-black/10 bg-transparent px-2.5 py-1.5 font-mono text-xs outline-none focus:border-indigo-500 dark:border-white/12"
            />
            {hostCheck.error && (
              <span role="alert" className="mt-1 block text-[10.5px] text-rose-500">
                {hostCheck.error}
              </span>
            )}
            {hostCheck.warning && (
              <span className="mt-1 block text-[10.5px] text-amber-600 dark:text-amber-400">
                {hostCheck.warning}
              </span>
            )}
          </label>

          <label className="block">
            <span className="mb-1 block text-[11px] text-zinc-500 dark:text-zinc-400">
              Model Selector
            </span>
            <select
              value={selectedModel}
              onChange={(e) => onSelectedModelChange(e.target.value)}
              className="w-full rounded-lg border border-black/10 bg-white px-2.5 py-1.5 text-xs outline-none dark:border-white/12 dark:bg-zinc-900"
            >
              {modelOptions.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>

          <div>
            <label className="block">
              <span className="mb-1 block text-[11px] text-zinc-500 dark:text-zinc-400">
                Search Grounding Provider
              </span>
              <select
                value={searchMode}
                onChange={(e) => onSearchModeChange(e.target.value)}
                aria-describedby="search-mode-note"
                className="w-full rounded-lg border border-black/10 bg-white px-2.5 py-1.5 text-xs outline-none dark:border-white/12 dark:bg-zinc-900"
              >
                <option value="duckduckgo">DuckDuckGo Grounding</option>
                <option value="offline">Offline-Only Mode</option>
              </select>
            </label>
            <p
              id="search-mode-note"
              className="mt-1 text-[10.5px] leading-snug text-zinc-500 dark:text-zinc-400"
            >
              {searchMode === "duckduckgo"
                ? "When a name or web address you extract has too few colors on its page, it is sent to html.duckduckgo.com (the name or web address you extract, plus the words \"brand color palette hex\")."
                : "Nothing is sent to a search engine. Extraction reads only the page you give it, and talks only to your Ollama host."}
            </p>
          </div>

          <div>
            <label className="block">
              <span className="mb-1 block text-[11px] text-zinc-500 dark:text-zinc-400">
                Extractor Persona
              </span>
              <select
                value={persona}
                onChange={(e) => onPersonaChange(e.target.value)}
                aria-describedby="persona-note"
                className="w-full rounded-lg border border-black/10 bg-white px-2.5 py-1.5 text-xs outline-none dark:border-white/12 dark:bg-zinc-900"
              >
                <option value="poetic-minimalist">Poetic Minimalist</option>
                <option value="design-system">Design System Token</option>
                <option value="editorial-brand">Editorial Brand</option>
              </select>
            </label>
            <p
              id="persona-note"
              className="mt-1 text-[10.5px] leading-snug text-zinc-500 dark:text-zinc-400"
            >
              Only used by AI Extract, to set the tone of the model's rationale. Color names
              elsewhere in the app come from the built-in offline namer.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
