import { useHistoryPage } from "../hooks/useHistoryPage";
import { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, FileUp, Search, Trash2 } from "lucide-react";
import { copyTextReliable } from "../lib/clipboard";
import { getColorInfoBatch } from "../lib/colorInfo";
import {
  countDuplicateSwatches,
  deleteSwatch,
  listSwatches,
  removeDuplicateSwatches,
  saveSwatch,
  SwatchRecord,
} from "../lib/db";
import { errorMessage } from "../lib/errors";
import { plainTextField } from "../lib/textInput";
import {
  ExportFormat,
  exportTokens,
  parseImportedTokensWithWarnings,
  renderSwatchCardDataUrl,
} from "../lib/tokens";

interface SwatchesViewProps {
  onSelectSwatch: (swatch: SwatchRecord) => void;
}

const FORMATS: { id: ExportFormat; label: string }[] = [
  { id: "tailwind-v4", label: "Tailwind v4" },
  { id: "css", label: "CSS Variables" },
  { id: "swiftui", label: "SwiftUI" },
  { id: "flutter", label: "Flutter" },
  { id: "w3c-json", label: "W3C JSON" },
];

export function SwatchesView({ onSelectSwatch }: SwatchesViewProps) {
  const [query, setQuery] = useState("");
  const [swatches, setSwatches] = useState<SwatchRecord[]>([]);
  const [format, setFormat] = useState<ExportFormat>("tailwind-v4");
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [copied, setCopied] = useState(false);
  const [pngStatus, setPngStatus] = useState<string | null>(null);
  const [pngSavedPath, setPngSavedPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string[]>([]);
  // Copies saved before repeats were prevented; offered for removal, never removed unasked.
  const [duplicates, setDuplicates] = useState(0);

  const history = useHistoryPage(swatches);
  const request = useRef(0);
  const [loading, setLoading] = useState(true);

  const refresh = async (q: string) => {
    const id = ++request.current;
    setLoading(true);
    try {
      const results = await listSwatches(q);
      if (id !== request.current) return;
      const count = await countDuplicateSwatches();
      if (id !== request.current) return;
      setSwatches(results);
      setDuplicates(count);
      setError(null);
    } catch (err) {
      if (id !== request.current) return;
      setSwatches([]);
      setError(`Couldn't load swatches: ${errorMessage(err)}`);
    } finally {
      if (id === request.current) setLoading(false);
    }
  };

  useEffect(() => {
    void refresh(query);
  }, [query]);

  const handleCopyAll = async () => {
    const code = exportTokens(
      swatches.map((s) => ({ name: s.name, hex: s.hex })),
      format
    );
    if (!(await copyTextReliable(code))) {
      setError("Couldn't copy to the clipboard.");
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const handleImport = async () => {
    const { tokens: parsed, warnings } = parseImportedTokensWithWarnings(importText);
    setNotice([]);
    if (parsed.length === 0) {
      setNotice(["No colors were found in that text.", ...warnings]);
      return;
    }
    let saved = 0;
    let skipped = 0;
    try {
      const infos = await getColorInfoBatch(parsed.map((tok) => tok.hex));
      for (const [i, tok] of parsed.entries()) {
        const outcome = await saveSwatch({
          hex: tok.hex,
          oklch: infos[i].oklchCss,
          displayP3: infos[i].displayP3Css,
          isWideGamut: false,
          name: tok.name,
          sourceApp: "Imported",
          kind: "solid",
        });
        if (outcome === "saved") saved += 1;
        else skipped += 1;
      }
    } catch (err) {
      // Keep the pasted text so the import can be retried.
      await refresh(query);
      setError(
        `Couldn't import all tokens (${saved} of ${parsed.length} saved): ${errorMessage(err)}`
      );
      return;
    }
    setImportText("");
    setImportOpen(false);
    setNotice([
      `Imported ${saved} ${saved === 1 ? "token" : "tokens"}.` +
        (skipped > 0 ? ` ${skipped} already saved and skipped.` : ""),
      ...warnings,
    ]);
    await refresh(query);
  };

  const handleRemoveDuplicates = async () => {
    let removed: number;
    try {
      removed = await removeDuplicateSwatches();
    } catch (err) {
      setError(`Couldn't remove the duplicates: ${errorMessage(err)}`);
      return;
    }
    setNotice([
      `Removed ${removed} duplicate ${removed === 1 ? "swatch" : "swatches"}. The oldest copy of each color is kept.`,
    ]);
    await refresh(query);
  };

  const handleDelete = async (id: number | undefined, e: React.MouseEvent) => {
    e.stopPropagation();
    if (id === undefined) return;
    try {
      await deleteSwatch(id);
    } catch (err) {
      setError(`Couldn't delete the swatch: ${errorMessage(err)}`);
      return;
    }
    await refresh(query);
  };

  const handleDownloadPng = async () => {
    const url = renderSwatchCardDataUrl(
      swatches.map((s) => ({ name: s.name, hex: s.hex }))
    );
    if (!url) {
      setError("Couldn't draw the PNG card.");
      return;
    }
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const savedPath = await invoke<string>("save_png_to_downloads", {
        dataUrl: url,
        filename: "colordesk-palette.png",
      });
      setError(null);
      setPngSavedPath(savedPath);
      setPngStatus(`Saved ${savedPath.split("/").pop()}`);
    } catch (err) {
      setError(`Couldn't save the PNG: ${errorMessage(err)}`);
      return;
    }
    setTimeout(() => {
      setPngStatus(null);
      setPngSavedPath(null);
    }, 4000);
  };

  return (
    <div className="flex h-full flex-col justify-between gap-2.5">
      <div className="flex items-center gap-2 rounded-lg border border-black/10 bg-black/[0.03] px-2.5 py-1.5 dark:border-white/10 dark:bg-white/[0.04]">
        <Search className="h-3.5 w-3.5 text-zinc-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => { history.reset(); setQuery(e.target.value); }}
          placeholder="Search swatches, hex, or source app..."
          aria-label="Search swatches"
          {...plainTextField}
          className="w-full bg-transparent text-xs outline-none placeholder:text-zinc-500"
        />
      </div>

      {error && (
        <p role="alert" className="text-[10.5px] leading-snug text-rose-500">
          {error}
        </p>
      )}
      {notice.length > 0 && (
        <div role="status" className="space-y-0.5 text-[10.5px] leading-snug text-zinc-600 dark:text-zinc-300">
          {notice.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}

      {duplicates > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[10.5px] text-amber-700 dark:text-amber-300">
          <span>
            {duplicates} duplicate {duplicates === 1 ? "swatch" : "swatches"} from before repeats were prevented.
          </span>
          <button
            type="button"
            onClick={handleRemoveDuplicates}
            className="shrink-0 rounded-md border border-amber-500/40 px-2 py-0.5 font-medium transition hover:bg-amber-500/15"
          >
            Remove duplicates
          </button>
        </div>
      )}

      {/* Swatches History */}
      <div key={history.current} className="flex-1 space-y-1.5 overflow-y-auto pr-0.5">
        <p className="text-[10px] font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
          Swatches History ({swatches.length})
        </p>
        {history.rows.map((swatch, idx) => (
          <div
            key={swatch.id ?? `${swatch.hex}-${idx}`}
            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-black/8 bg-black/[0.02] px-2.5 py-1.5 text-left transition hover:bg-black/[0.05] dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/[0.07]"
          >
            <button type="button" onClick={() => onSelectSwatch(swatch)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
              <span
                className="h-5 w-5 shrink-0 rounded-md border border-white/15 shadow-sm"
                style={{
                  background:
                    swatch.kind === "gradient" && swatch.gradientCss
                      ? swatch.gradientCss
                      : swatch.hex,
                }}
              />
              <div className="min-w-0">
                <p className="truncate text-[11.5px] font-medium">
                  {swatch.name}
                </p>
                <p className="font-mono text-[9.5px] text-zinc-500 dark:text-zinc-400">
                  HEX {swatch.hex}
                </p>
              </div>
            </button>
            <div className="flex shrink-0 items-center gap-1.5">
              {swatch.sourceApp && (
                <span className="rounded-full border border-black/10 bg-black/5 px-2 py-0.5 text-[9.5px] text-zinc-600 dark:border-white/10 dark:bg-white/8 dark:text-zinc-300">
                  {swatch.sourceApp}
                </span>
              )}
              {swatch.id !== undefined && (
                <button
                  type="button"
                  aria-label={`Delete ${swatch.name}`}
                  onClick={(e) => handleDelete(swatch.id, e)}
                  className="rounded p-1 text-zinc-400 transition hover:bg-rose-500/15 hover:text-rose-400"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {history.controls}
      {/* Import / Export Hub */}
      <div className="rounded-xl border border-black/10 bg-black/[0.02] p-2.5 dark:border-white/10 dark:bg-white/[0.03]">
        <p className="mb-1.5 text-[10px] font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
          Import / Export Hub
        </p>

        {importOpen && (
          <div className="mb-2 space-y-1.5">
            <textarea
              rows={3}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="Paste CSS :root, Tailwind @theme, or W3C JSON..."
              {...plainTextField}
              className="w-full rounded-lg border border-black/10 bg-transparent p-1.5 font-mono text-[10px] outline-none dark:border-white/12"
            />
            <button
              type="button"
              onClick={handleImport}
              className="w-full rounded-md bg-indigo-500 py-1 text-[11px] font-medium text-white"
            >
              Parse & Import Tokens
            </button>
          </div>
        )}

        <div className="mb-2 flex flex-wrap gap-1">
          {FORMATS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFormat(f.id)}
              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                format === f.id
                  ? "border-indigo-400 bg-indigo-500/20 text-indigo-600 dark:text-indigo-200"
                  : "border-black/10 bg-black/5 text-zinc-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={loading || !swatches.length}
            onClick={handleCopyAll}
            className="flex items-center justify-center gap-1 rounded-lg border border-black/10 bg-black/5 py-1.5 text-[10.5px] font-medium transition hover:bg-black/10 dark:border-white/10 dark:bg-white/8 dark:hover:bg-white/15"
          >
            {copied ? (
              <Check className="h-3 w-3 text-emerald-400" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
            {copied ? "Copied" : query.trim() ? "Copy matches" : "Copy All"}
          </button>
          <button
            type="button"
            onClick={() => setImportOpen((v) => !v)}
            className="flex items-center justify-center gap-1 rounded-lg border border-black/10 bg-black/5 py-1.5 text-[10.5px] font-medium transition hover:bg-black/10 dark:border-white/10 dark:bg-white/8 dark:hover:bg-white/15"
          >
            <FileUp className="h-3 w-3" />
            Import
          </button>
          <button
            type="button"
            disabled={loading || !swatches.length}
            onClick={handleDownloadPng}
            className="flex min-w-0 items-center justify-center gap-1 rounded-lg border border-black/10 bg-black/5 py-1.5 text-[10.5px] font-medium transition hover:bg-black/10 dark:border-white/10 dark:bg-white/8 dark:hover:bg-white/15"
          >
            <Download className="h-3 w-3 shrink-0" />
            <span className="min-w-0 truncate" title={pngSavedPath ?? undefined}>
              {pngStatus ?? "PNG Card"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
