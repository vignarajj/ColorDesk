import { useEffect, useState } from "react";
import type { useExtractionSession } from "../hooks/useExtractionSession";
import { Bookmark, Check, Code2, Folder, Loader2, Sparkles } from "lucide-react";
import { deleteTemplate, listTemplates, saveBrandTemplate, type TemplateRecord } from "../lib/db";
import { errorMessage } from "../lib/errors";
import { plainTextField } from "../lib/textInput";
import { normalizeToken, type BrandToken } from "../lib/brandTokens";
import { TemplatesList } from "./TemplatesList";

export type { BrandToken };

export interface BrandExtraction {
  target: string;
  tokens: BrandToken[];
  rationale: string;
  /** "css" | "pasted" | "search" | "model": where the colors really came from. */
  sourceUsed: string;
  /** "ai" when the model chose the tokens; "heuristic" when Ollama was unavailable; "saved" for a template
   * opened from the saved list. */
  status: "ai" | "heuristic" | "saved";
  warnings: string[];
}

const SOURCE_LABELS: Record<string, string> = {
  css: "page CSS",
  pasted: "pasted CSS",
  search: "web search",
  model: "model knowledge only",
  saved: "saved template",
};

interface ExtractViewProps {
  session: ReturnType<typeof useExtractionSession>;
  ollamaHost: string;
  model: string;
  searchMode: string;
  persona: string;
  onApplyToSandbox: (tokens: BrandToken[]) => void;
  onExportTokens: (tokens: BrandToken[]) => Promise<void>;
}

export function ExtractView({
  session,
  ollamaHost,
  model,
  searchMode,
  persona,
  onApplyToSandbox,
  onExportTokens,
}: ExtractViewProps) {
  const {
    requestId, input, setInput, loading, setLoading, error, setError,
    result, setResult, openedTemplateId, setOpenedTemplateId,
  } = session;
  // How the last press of Template ended, shown on the button for a moment.
  const [templateStatus, setTemplateStatus] = useState<"saved" | "duplicate" | null>(null);
  const [templates, setTemplates] = useState<TemplateRecord[]>([]);
  const [templatesError, setTemplatesError] = useState<string | null>(null);
  const [showTemplates, setShowTemplates] = useState(false);

  const refreshTemplates = async () => {
    try {
      setTemplates(await listTemplates());
      setTemplatesError(null);
    } catch (err) {
      setTemplatesError(`Couldn't load the saved templates: ${errorMessage(err)}`);
    }
  };

  useEffect(() => {
    void refreshTemplates();
  }, []);

  const handleExtract = async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    // Never leave the previous brand on screen next to a new input or a new error.
    setResult(null);
    setOpenedTemplateId(null);
    setTemplateStatus(null);
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const res = await invoke<BrandExtraction>("extract_brand_palette", {
        ollamaHost,
        model,
        targetInput: input,
        searchMode,
        persona,
      });
      if (id !== requestId.current) return;
      setResult({ ...res, tokens: res.tokens.map(normalizeToken) });
    } catch (err) {
      if (id === requestId.current) setError(errorMessage(err));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  };

  const handleSaveTemplate = async () => {
    if (!result) return;
    let outcome: "saved" | "duplicate";
    try {
      outcome = await saveBrandTemplate(
        result.target || "Extracted Brand",
        result.target,
        JSON.stringify(result.tokens),
        result.rationale
      );
    } catch (err) {
      setError(`Couldn't save the template: ${errorMessage(err)}`);
      return;
    }
    setError(null);
    setTemplateStatus(outcome);
    setTimeout(() => setTemplateStatus(null), 1500);
    await refreshTemplates();
  };

  const handleShowTemplates = () => {
    setShowTemplates(true);
    void refreshTemplates();
  };

  const handleOpenTemplate = (template: TemplateRecord) => {
    requestId.current++;
    setLoading(false);
    const target = template.sourceUrl ?? template.title;
    setInput(target);
    setError(null);
    setTemplateStatus(null);
    setOpenedTemplateId(template.id);
    setResult({
      target,
      tokens: template.tokens,
      rationale: template.rationale,
      sourceUsed: "saved",
      status: "saved",
      warnings: [],
    });
    setShowTemplates(false);
  };

  const handleDeleteTemplate = async (template: TemplateRecord) => {
    try {
      await deleteTemplate(template.id);
    } catch (err) {
      setTemplatesError(`Couldn't delete the template: ${errorMessage(err)}`);
      return;
    }
    if (template.id === openedTemplateId) setOpenedTemplateId(null);
    await refreshTemplates();
  };

  if (showTemplates) {
    return (
      <TemplatesList
        templates={templates}
        error={templatesError}
        onOpen={handleOpenTemplate}
        onDelete={(template) => void handleDeleteTemplate(template)}
        onBack={() => setShowTemplates(false)}
      />
    );
  }

  return (
    <div className="flex h-full flex-col justify-between gap-2.5">
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="w-[72px]" aria-hidden="true" />
          <p className="text-center text-xs font-semibold tracking-tight text-zinc-700 dark:text-zinc-200">
            AI Website Brand Extractor
          </p>
          <button
            type="button"
            onClick={handleShowTemplates}
            aria-label={templatesError ? "Saved templates" : `Saved templates (${templates.length})`}
            className="flex w-[72px] items-center justify-center gap-1 rounded-lg border border-black/10 bg-black/5 py-1 text-[10.5px] font-medium transition hover:bg-black/10 dark:border-white/10 dark:bg-white/8 dark:hover:bg-white/15"
          >
            <Folder className="h-3 w-3" />
            {templatesError ? "Saved" : `Saved (${templates.length})`}
          </button>
        </div>

        {/* URL / Brand / CSS Input */}
        <div className="flex gap-1.5">
          <input
            type="text"
            value={input}
            onChange={(e) => {
              requestId.current++;
              setInput(e.target.value);
              setLoading(false);
              setResult(null);
              setError(null);
              setOpenedTemplateId(null);
              setTemplateStatus(null);
            }}
            placeholder="https://linear.app, brand, or CSS..."
            aria-label="Website URL or brand name"
            {...plainTextField}
            className="min-w-0 flex-1 rounded-lg border border-black/10 bg-black/[0.03] px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500 dark:border-white/12 dark:bg-white/[0.04]"
          />
          <button
            type="button"
            disabled={loading}
            onClick={handleExtract}
            className="flex shrink-0 items-center gap-1 rounded-lg bg-indigo-500 px-2.5 py-1.5 text-[11px] font-medium text-white shadow-sm transition hover:bg-indigo-400 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            Extract
          </button>
        </div>
        {error && (
          <p className="mt-1 text-[10.5px] text-rose-500">{error}</p>
        )}
      </div>

      {result ? (
        <>
          {/* 2x2 Brand Token Cards */}
          <div className="grid grid-cols-2 gap-2">
            {result.tokens.slice(0, 4).map((tok) => (
              <div
                key={`${tok.role}-${tok.hex}`}
                className="rounded-xl border border-black/10 bg-black/[0.02] p-2 dark:border-white/10 dark:bg-white/[0.03]"
              >
                <div
                  className="mb-1.5 h-11 w-full rounded-lg border border-white/10"
                  style={{ backgroundColor: tok.hex }}
                />
                <p className="truncate text-xs font-semibold">{tok.name}</p>
                <p className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                  {tok.hex} • {tok.role}
                </p>
              </div>
            ))}
          </div>

          {/* Rationale and provenance */}
          <div className="rounded-xl border border-black/8 bg-black/[0.02] p-2.5 dark:border-white/10 dark:bg-white/[0.03]">
            <div className="mb-0.5 flex items-center justify-between gap-2">
              <p className="text-[10.5px] font-semibold">
                {result.status === "heuristic"
                  ? "How these were picked"
                  : result.status === "saved"
                    ? "Saved rationale"
                    : "AI Rationale"}
              </p>
              <div className="flex shrink-0 items-center gap-1">
                {result.status === "heuristic" && (
                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-600 dark:text-amber-400">
                    Heuristic (Ollama unavailable)
                  </span>
                )}
                <span
                  title={`source: ${result.sourceUsed}`}
                  className="rounded bg-black/5 px-1.5 py-0.5 font-mono text-[9px] text-zinc-500 dark:bg-white/10 dark:text-zinc-400"
                >
                  {SOURCE_LABELS[result.sourceUsed] ?? result.sourceUsed}
                </span>
              </div>
            </div>
            <p className="line-clamp-3 text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-300">
              {result.rationale}
            </p>
            {result.warnings.map((warning) => (
              <p
                key={warning}
                title={warning}
                className="mt-1 line-clamp-3 text-[10px] leading-snug text-amber-600 dark:text-amber-400"
              >
                {warning}
              </p>
            ))}
          </div>
        </>
      ) : (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-black/10 p-4 text-center text-[11px] text-zinc-500 dark:border-white/12 dark:text-zinc-400">
          {loading
            ? "Extracting…"
            : "Enter a website URL, brand name, or CSS above and press Extract. Without Ollama, paste CSS with at least two hex colors to try rule-based extraction."}
        </div>
      )}

      {/* Bottom Actions: only for a real result */}
      <div role="group" aria-label="Extraction actions" className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          disabled={!result || openedTemplateId !== null}
          onClick={handleSaveTemplate}
          className="flex items-center justify-center gap-1 rounded-xl border border-black/10 bg-black/[0.03] px-2 py-2 text-[11px] font-medium transition hover:bg-black/[0.06] disabled:opacity-40 disabled:hover:bg-black/[0.03] dark:border-white/10 dark:bg-white/[0.05] dark:hover:bg-white/[0.1]"
        >
          {templateStatus === "saved" || openedTemplateId !== null ? (
            <Check className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <Bookmark className="h-3.5 w-3.5" />
          )}
          {openedTemplateId !== null || templateStatus === "saved"
            ? "Saved"
            : templateStatus === "duplicate"
              ? "Already saved"
              : "Template"}
        </button>
        <button
          type="button"
          disabled={!result}
          onClick={() => result && onApplyToSandbox(result.tokens)}
          className="flex items-center justify-center gap-1 rounded-xl border border-black/10 bg-black/[0.03] px-2 py-2 text-[11px] font-medium transition hover:bg-black/[0.06] disabled:opacity-40 disabled:hover:bg-black/[0.03] dark:border-white/10 dark:bg-white/[0.05] dark:hover:bg-white/[0.1]"
        >
          Sandbox
        </button>
        <button
          type="button"
          disabled={!result}
          onClick={() => result && void onExportTokens(result.tokens)}
          className="flex items-center justify-center gap-1 rounded-xl border border-black/10 bg-black/[0.03] px-2 py-2 text-[11px] font-medium transition hover:bg-black/[0.06] disabled:opacity-40 disabled:hover:bg-black/[0.03] dark:border-white/10 dark:bg-white/[0.05] dark:hover:bg-white/[0.1]"
        >
          <Code2 className="h-3.5 w-3.5" />
          Export
        </button>
      </div>
    </div>
  );
}
