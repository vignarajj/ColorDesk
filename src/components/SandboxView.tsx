import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bookmark,
  Check,
  CheckCircle2,
  Contrast,
  Copy,
  Folder,
  Shuffle,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  contrastRatio,
  fixContrastOklch,
  readableTextOn,
  SandboxPalette,
  shufflePaletteRoles,
} from "../lib/contrast";
import { copyTextReliable } from "../lib/clipboard";
import { deleteTheme, listThemes, saveComponentTheme, type ThemeRecord } from "../lib/db";
import { errorMessage } from "../lib/errors";
import { currentPalette, type SandboxMode, type SandboxState } from "../lib/sandbox";
import { ThemesList } from "./ThemesList";

interface SandboxViewProps {
  /** Both sides of the sandbox and the one on screen. */
  sandbox: SandboxState;
  /** An edit to the palette of the side on screen. */
  onChange: (next: SandboxPalette) => void;
  onModeChange: (mode: SandboxMode) => void;
  /** Rebuild the dark side from the light side and show it. */
  onGenerateDark: () => void;
  /** A saved theme was opened: it replaces the sandbox. */
  onOpenTheme: (state: SandboxState) => void;
}

// The sandbox paints its own surface, so its controls follow the side on screen, not the app's theme:
// a dark app theme with the light side would otherwise put white-on-white buttons on a light surface.
const ACTION_BUTTON: Record<SandboxMode, string> = {
  light: "border-current/10 bg-white/70 text-zinc-900 hover:bg-white",
  dark: "border-white/15 bg-white/10 text-zinc-100 hover:bg-white/20",
};
const STATUS_PILL: Record<SandboxMode, { success: string; warning: string; error: string }> = {
  light: { success: "text-emerald-700", warning: "text-amber-700", error: "text-rose-700" },
  dark: { success: "text-emerald-300", warning: "text-amber-300", error: "text-rose-300" },
};

const ALREADY_SAVED = "Already saved";

// The six colors of a palette, in the order they are explained: what each is called and what it is for.
const COLOR_ROLES = [
  { role: "surface", name: "Surface", use: "Page background" },
  { role: "card", name: "Card", use: "Panels on the page" },
  { role: "text", name: "Text", use: "Writing on cards" },
  { role: "primary", name: "Primary", use: "Main buttons" },
  { role: "secondary", name: "Secondary", use: "Supporting color" },
  { role: "accent", name: "Accent", use: "Highlights" },
] as const;

export function SandboxView({ sandbox, onChange, onModeChange, onGenerateDark, onOpenTheme }: SandboxViewProps) {
  const { mode } = sandbox;
  const palette = currentPalette(sandbox);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [themes, setThemes] = useState<ThemeRecord[]>([]);
  const [themesError, setThemesError] = useState<string | null>(null);
  const [showThemes, setShowThemes] = useState(false);
  const contrast = contrastRatio(palette.text, palette.card, 4.5);

  const handleShuffle = () => {
    const next = shufflePaletteRoles(palette);
    if (next === palette) {
      setNotice("No accessible shuffle: every other arrangement leaves a role too faint on the card.");
      return;
    }
    setNotice(null);
    onChange(next);
  };

  const handleFixContrast = () => {
    setNotice(null);
    const fixedText = fixContrastOklch(palette.text, palette.card, 4.5);
    onChange({ ...palette, text: fixedText });
  };

  const refreshThemes = async () => {
    try {
      setThemes(await listThemes());
      setThemesError(null);
    } catch (err) {
      setThemesError(`Couldn't load the saved themes: ${errorMessage(err)}`);
    }
  };

  useEffect(() => {
    void refreshThemes();
  }, []);

  // A theme stores both palettes. Recompute contrast when opened.
  const handleSaveTheme = async () => {
    let outcome: "saved" | "duplicate";
    try {
      outcome = await saveComponentTheme(
        `Theme ${new Date().toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`,
        JSON.stringify(sandbox)
      );
    } catch (err) {
      setSaveError(`Couldn't save the theme: ${errorMessage(err)}`);
      return;
    }
    setSaveError(null);
    if (outcome === "saved") {
      setStatusMsg("Saved");
      setTimeout(() => setStatusMsg(null), 1400);
    } else {
      setNotice(ALREADY_SAVED);
      setTimeout(() => setNotice((current) => (current === ALREADY_SAVED ? null : current)), 1400);
    }
    await refreshThemes();
  };

  const handleOpenTheme = (theme: ThemeRecord) => {
    if (!theme.state) return;
    setNotice(null);
    setShowThemes(false);
    onOpenTheme(theme.state);
  };

  const handleDeleteTheme = async (theme: ThemeRecord) => {
    try {
      await deleteTheme(theme.id);
    } catch (err) {
      setThemesError(`Couldn't delete the theme: ${errorMessage(err)}`);
      return;
    }
    await refreshThemes();
  };

  const handleCopyCss = async () => {
    const css = `:root {\n  --surface: ${palette.surface};\n  --card: ${palette.card};\n  --text: ${palette.text};\n  --primary: ${palette.primary};\n  --secondary: ${palette.secondary};\n  --accent: ${palette.accent};\n}`;
    if (!(await copyTextReliable(css))) {
      setNotice("Couldn't copy to the clipboard.");
      return;
    }
    setStatusMsg("Copied");
    setTimeout(() => setStatusMsg(null), 1400);
  };

  if (showThemes) {
    return (
      <ThemesList
        themes={themes}
        error={themesError}
        onOpen={handleOpenTheme}
        onDelete={(theme) => void handleDeleteTheme(theme)}
        onBack={() => setShowThemes(false)}
      />
    );
  }

  return (
    <div
      data-testid="sandbox"
      data-mode={mode}
      className="flex min-h-full flex-col gap-2.5 rounded-xl border border-current/10 p-3 transition-colors"
      style={{ backgroundColor: palette.surface, color: palette.text }}
    >
      {/* What this is */}
      <div>
        <p className="text-sm font-semibold tracking-tight">Live Component Sandbox</p>
        <p className="mt-0.5 text-[10.5px] leading-snug opacity-75">
          Try your colors on real buttons, a card and a chart. Change a color, check the text contrast, then
          copy the CSS or save the theme.
        </p>
      </div>

      {/* Light / Dark: which side of the sandbox is on screen; and the saved themes */}
      <div className="flex items-center justify-between">
        <div role="group" aria-label="Sandbox appearance" className="flex w-fit rounded-full border border-current/20 p-0.5">
          {(["light", "dark"] as const).map((side) => (
            <button
              key={side}
              type="button"
              aria-pressed={mode === side}
              onClick={() => {
                if (mode !== side) onModeChange(side);
              }}
              className={`rounded-full px-3 py-0.5 text-[10.5px] font-medium transition hover:bg-current/10 ${
                mode === side ? "bg-current/15 font-semibold" : "opacity-70"
              }`}
            >
              {side === "light" ? "Light" : "Dark"}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            setShowThemes(true);
            void refreshThemes();
          }}
          aria-label={themesError ? "Saved themes" : `Saved themes (${themes.length})`}
          className="flex items-center gap-1 rounded-full border border-current/20 px-2.5 py-0.5 text-[10.5px] font-medium transition hover:bg-current/10"
        >
          <Folder className="h-3 w-3" />
          {themesError ? "Saved" : `Saved (${themes.length})`}
        </button>
      </div>

      {/* The six colors, named, with what each is for */}
      <div>
        <p className="mb-1 text-[10.5px] font-medium opacity-70">
          Colors. Primary, secondary and accent are shared by Light and Dark; surface, card and text belong
          to the side on screen.
        </p>
        <div className="grid grid-cols-2 gap-1.5">
          {COLOR_ROLES.map(({ role, name, use }) => (
            <label
              key={role}
              data-testid={`color-${role}`}
              className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-current/15 px-1.5 py-1 transition hover:bg-current/10"
            >
              <span
                className="relative h-5 w-5 shrink-0 overflow-hidden rounded-md border border-current/30"
                style={{ backgroundColor: palette[role] }}
              >
                <input
                  type="color"
                  aria-label={`Edit ${role} color`}
                  value={palette[role]}
                  onChange={(e) => onChange({ ...palette, [role]: e.target.value.toUpperCase() })}
                  className="absolute inset-0 cursor-pointer opacity-0"
                />
              </span>
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block text-[10.5px] font-semibold">{name}</span>
                <span className="block truncate text-[9.5px] opacity-70">{use}</span>
              </span>
              <span className="shrink-0 font-mono text-[9.5px] opacity-80">{palette[role]}</span>
            </label>
          ))}
        </div>
        <div className="mt-1.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleSaveTheme}
            title="Keep both sides in your saved themes"
            className="flex items-center gap-1 rounded-lg border border-current/20 px-2 py-1 text-[10.5px] font-medium transition hover:bg-current/10"
          >
            {statusMsg === "Saved" ? (
              <Check className="h-3 w-3 text-emerald-500" />
            ) : (
              <Bookmark className="h-3 w-3" />
            )}
            Save theme
          </button>
          <button
            type="button"
            onClick={handleCopyCss}
            title="Copy the six colors as CSS variables"
            className="flex items-center gap-1 rounded-lg border border-current/20 px-2 py-1 text-[10.5px] font-medium transition hover:bg-current/10"
          >
            {statusMsg === "Copied" ? (
              <Check className="h-3 w-3 text-emerald-500" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
            Copy CSS
          </button>
        </div>
      </div>

      {notice && (
        <p role="status" className="text-[10.5px] leading-snug opacity-80">
          {notice}
        </p>
      )}

      {saveError && (
        <p role="alert" className="text-[10.5px] leading-snug text-rose-500">
          {saveError}
        </p>
      )}

      {/* Button Row */}
      <div>
        <p className="mb-1.5 text-[10.5px] font-medium opacity-70">Buttons</p>
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            className="rounded-lg px-2.5 py-1.5 text-xs font-medium shadow-sm transition active:scale-[0.98]"
            style={{ backgroundColor: palette.primary, color: readableTextOn(palette.primary) }}
          >
            Primary
          </button>
          <button
            type="button"
            className="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition"
            style={{
              backgroundColor: `${palette.primary}1F`,
              borderColor: `${palette.primary}40`,
              color: palette.primary,
            }}
          >
            Secondary
          </button>
          <button
            type="button"
            className="rounded-lg px-2.5 py-1.5 text-xs font-medium transition hover:bg-current/10"
            style={{ color: palette.primary }}
          >
            Ghost
          </button>
        </div>
      </div>

      {/* Glassmorphism Card */}
      <div
        className="rounded-xl border border-current/10 p-2.5 shadow-sm backdrop-blur-md"
        style={{ backgroundColor: palette.card }}
      >
        <p className="mb-2 text-[10.5px] font-medium opacity-70">Card and status labels</p>
        <div className="flex flex-wrap gap-1.5">
          <span className={`inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[10.5px] font-medium ${STATUS_PILL[mode].success}`}>
            <CheckCircle2 className="h-3 w-3" /> Success
          </span>
          <span className={`inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-[10.5px] font-medium ${STATUS_PILL[mode].warning}`}>
            <AlertTriangle className="h-3 w-3" /> Warning
          </span>
          <span className={`inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-1 text-[10.5px] font-medium ${STATUS_PILL[mode].error}`}>
            <XCircle className="h-3 w-3" /> Error
          </span>
        </div>
      </div>

      {/* Data Viz + WCAG text contrast */}
      <div className="grid grid-cols-2 gap-2.5">
        <div
          className="rounded-xl border border-current/10 p-2.5"
          style={{ backgroundColor: palette.card }}
        >
          <p className="mb-1 text-[10.5px] font-medium opacity-70">Chart</p>
          <svg viewBox="0 0 120 48" className="h-12 w-full overflow-visible">
            <defs>
              <linearGradient id="sparkGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor={palette.accent} />
                <stop offset="50%" stopColor={palette.primary} />
                <stop offset="100%" stopColor={palette.secondary} />
              </linearGradient>
            </defs>
            <path
              d="M 4 38 Q 28 12, 48 22 T 86 26 T 116 8"
              fill="none"
              stroke="url(#sparkGrad)"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <circle cx="48" cy="22" r="3" fill={palette.primary} />
            <circle cx="86" cy="26" r="3" fill={palette.secondary} />
            <circle cx="116" cy="8" r="3" fill={palette.accent} />
          </svg>
        </div>

        <div
          className="flex flex-col justify-between rounded-xl border border-current/10 p-2.5"
          style={{ backgroundColor: palette.card }}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] font-medium opacity-70">Text contrast</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ${
                contrast.passes
                  ? "bg-emerald-500/20 text-emerald-500"
                  : "bg-rose-500/20 text-rose-500"
              }`}
            >
              {contrast.passes ? "Pass" : "Fail"}
            </span>
          </div>
          <p className="text-xl font-bold tracking-tight">{(Math.floor(contrast.ratio * 100) / 100).toFixed(2)}:1</p>
          <p className="text-[9px] leading-snug opacity-70">Text on the card. WCAG AA requires 4.5:1 for normal text.</p>
          <button
            type="button"
            onClick={handleFixContrast}
            title="Changes only the text color, until it reaches 4.5:1"
            className="flex items-center justify-center gap-1 rounded-md border border-current/15 px-2 py-1 text-[10px] font-medium transition hover:bg-current/10"
          >
            <Sparkles className="h-3 w-3" />
            Fix Contrast
          </button>
        </div>
      </div>

      {/* Bottom Actions */}
      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={handleShuffle}
            aria-describedby="sandbox-shuffle-help"
            className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium shadow-sm transition ${ACTION_BUTTON[mode]}`}
          >
            <Shuffle className="h-3.5 w-3.5" />
            Shuffle Roles
          </button>
          <p id="sandbox-shuffle-help" className="text-[9.5px] leading-snug opacity-70">
            Swaps primary, secondary and accent, keeping each readable on the card.
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <button
            type="button"
            aria-describedby="sandbox-dark-help"
            onClick={() => {
              setNotice(null);
              onGenerateDark();
            }}
            className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium shadow-sm transition ${ACTION_BUTTON[mode]}`}
          >
            <Contrast className="h-3.5 w-3.5" />
            Generate Dark Twin
          </button>
          <p id="sandbox-dark-help" className="text-[9.5px] leading-snug opacity-70">
            Builds the dark side from the light side. It replaces any edits you made to the dark side.
          </p>
        </div>
      </div>
    </div>
  );
}
