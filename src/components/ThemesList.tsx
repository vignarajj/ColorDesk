import { useHistoryPage } from "../hooks/useHistoryPage";
import { ArrowLeft, Trash2 } from "lucide-react";
import type { ThemeRecord } from "../lib/db";

interface ThemesListProps {
  themes: ThemeRecord[];
  error: string | null;
  onOpen: (theme: ThemeRecord) => void;
  onDelete: (theme: ThemeRecord) => void;
  onBack: () => void;
}

/** "19 Nov 2026" in the reader's locale; the database stores UTC as "YYYY-MM-DD HH:MM:SS". */
function savedOn(createdAt: string): string {
  const date = new Date(`${createdAt.replace(" ", "T")}Z`);
  return Number.isNaN(date.getTime())
    ? createdAt
    : date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/** The sandbox themes saved with the bookmark: open one to bring its colors back, or delete it. */
export function ThemesList({ themes, error, onOpen, onDelete, onBack }: ThemesListProps) {
  const history = useHistoryPage(themes);
  return (
    <div className="flex h-full flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="flex items-center gap-1 rounded-lg border border-black/10 bg-black/5 px-2 py-1 text-[11px] font-medium transition hover:bg-black/10 dark:border-white/10 dark:bg-white/8 dark:hover:bg-white/15"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>
        <p className="text-xs font-semibold tracking-tight text-zinc-700 dark:text-zinc-200">
          Saved themes ({themes.length})
        </p>
        <span className="w-[52px]" aria-hidden="true" />
      </div>

      {error && (
        <p role="alert" className="text-[10.5px] leading-snug text-rose-500">
          {error}
        </p>
      )}

      {themes.length === 0 && !error ? (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-black/10 p-4 text-center text-[11px] text-zinc-500 dark:border-white/12 dark:text-zinc-400">
          No saved themes yet. Press the bookmark in the Sandbox to keep its colors here.
        </div>
      ) : (
        <ul key={history.current} className="flex-1 space-y-1.5 overflow-y-auto pr-0.5">
          {history.rows.map((theme) => (
            <li
              key={theme.id}
              className="flex items-center gap-1 rounded-lg border border-black/8 bg-black/[0.02] dark:border-white/10 dark:bg-white/[0.03]"
            >
              <button
                type="button"
                aria-label={`Open ${theme.name}`}
                disabled={theme.state === null}
                onClick={() => onOpen(theme)}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-black/[0.05] disabled:opacity-50 dark:hover:bg-white/[0.07]"
              >
                {/* Both surfaces, then the brand colors the two sides share. */}
                <span className="flex shrink-0 -space-x-1">
                  {theme.state &&
                    [
                      theme.state.light.surface,
                      theme.state.dark.surface,
                      theme.state.light.primary,
                      theme.state.light.secondary,
                      theme.state.light.accent,
                    ].map((hex, i) => (
                      <span
                        key={i}
                        data-testid="theme-swatch"
                        data-hex={hex}
                        className="h-4 w-4 rounded-full border border-white/20"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[11.5px] font-medium">{theme.name}</span>
                  <span className="block text-[9.5px] text-zinc-500 dark:text-zinc-400">
                    {theme.state ? savedOn(theme.createdAt) : "Colors can't be read"}
                  </span>
                </span>
              </button>
              <button
                type="button"
                aria-label={`Delete theme ${theme.name}`}
                onClick={() => onDelete(theme)}
                className="mr-1 rounded p-1 text-zinc-400 transition hover:bg-rose-500/15 hover:text-rose-400"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {history.controls}
    </div>
  );
}
