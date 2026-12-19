import { useExtractionSession } from "./hooks/useExtractionSession";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { Monitor, Moon, Pin, PinOff, Sun, X } from "lucide-react";
import { ExtractView } from "./components/ExtractView";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { PickerView } from "./components/PickerView";
import { SandboxView } from "./components/SandboxView";
import { TabBar } from "./components/TabBar";
import { SettingsView } from "./components/SettingsView";
import { SwatchesView } from "./components/SwatchesView";
import { fixContrastOklch, SandboxPalette } from "./lib/contrast";
import { createSandbox, currentPalette, editCurrent, rebuildDark, showMode, type SandboxState } from "./lib/sandbox";
import { getColorInfoBatch } from "./lib/colorInfo";
import { saveSwatch } from "./lib/db";
import { errorMessage } from "./lib/errors";
import { findTokenHex, type BrandToken } from "./lib/brandTokens";
import { repairPlaceholderSwatches } from "./lib/repair";
import { useOllama } from "./hooks/useOllama";
import { usePickerState } from "./hooks/usePickerState";
import { usePinnedWindow } from "./hooks/usePinnedWindow";
import { useSettings } from "./hooks/useSettings";
import { ThemeMode, useTheme } from "./hooks/useTheme";

export type TabId = "picker" | "swatches" | "sandbox" | "extract" | "settings";
export type { ThemeMode };

const TABS: { id: TabId; label: string }[] = [
  { id: "picker", label: "Picker" },
  { id: "swatches", label: "Swatches" },
  { id: "sandbox", label: "Sandbox" },
  { id: "extract", label: "AI Extract" },
  { id: "settings", label: "Settings" },
];

export default function App() {
  const extraction = useExtractionSession();
  const [activeTab, setActiveTab] = useState<TabId>("picker");
  const [sandbox, setSandbox] = useState<SandboxState>(() =>
    createSandbox({
      surface: "#F1F5F9",
      card: "#FFFFFF",
      text: "#0F172A",
      primary: "#4353FF",
      secondary: "#00A389",
      accent: "#FF6B57",
    })
  );
  const sandboxPalette: SandboxPalette = currentPalette(sandbox);
  const [dbError, setDbError] = useState<string | null>(null);

  const errorPrefix = (action: string) => `Couldn't ${action}: `;
  const reportDbError = (action: string, err: unknown) =>
    setDbError(errorPrefix(action) + errorMessage(err));

  const settings = useSettings(reportDbError);
  const { searchMode, persona, persistSetting } = settings;
  const { theme, isDark, cycleTheme, applySaved: applySavedTheme } = useTheme(persistSetting);
  const ollama = useOllama(persistSetting);
  const { ollamaHost, ollamaConnected, selectedModel, pingOllama } = ollama;
  const picker = usePickerState(reportDbError, (action) => {
    setDbError(current => !action || current?.startsWith(errorPrefix(action)) ? null : current);
  });
  const { pinned, togglePinned } = usePinnedWindow(reportDbError);

  // One-time repair of swatches saved with placeholder color values by older versions.
  const runColorRepair = async () => {
    try {
      await repairPlaceholderSwatches();
    } catch (err) {
      reportDbError("repair saved colors", err);
    }
  };

  // Problems the app found while starting (for example a global shortcut another app holds).
  const showStartupIssues = async () => {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const issues = await invoke<string[]>("get_startup_issues");
      if (issues.length > 0) setDbError(issues.join(" "));
    } catch {
      // Outside the desktop app there is nothing to report.
    }
  };

  useEffect(() => {
    void showStartupIssues();
    void (async () => {
      const { saved, loaded: settingsLoaded } = await settings.loadSaved();
      ollama.applySaved(saved);
      settings.applySaved(saved);
      applySavedTheme(saved);
      if (settingsLoaded) void runColorRepair();
      await pingOllama(saved.ollamaHost);
    })();
  }, []);

  // A swatch can be deleted on the Swatches tab, so look again when the Picker comes back.
  useEffect(() => {
    if (activeTab === "picker") void picker.refreshSaved();
  }, [activeTab]);

  const handleHide = async () => {
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().hide();
    } catch {
      // Non-Tauri browser/test environment
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className={isDark ? "dark h-full w-full" : "h-full w-full"}>
        <div
          className="flex h-[580px] w-[420px] flex-col rounded-xl border border-slate-200/90 bg-white/95 text-slate-900 shadow-2xl backdrop-blur-2xl dark:border-white/12 dark:bg-zinc-900/85 dark:text-zinc-100"
          data-theme={isDark ? "dark" : "light"}
        >
          {/* Top Utility Header */}
          {/* While pinned, the header's own area (not its buttons) drags the window. */}
          <header
            {...(pinned ? { "data-tauri-drag-region": true } : {})}
            className="flex items-center justify-between px-3.5 pt-3 pb-2"
          >
            <div {...(pinned ? { "data-tauri-drag-region": true } : {})} className="flex items-center gap-2">
              <span
                {...(pinned ? { "data-tauri-drag-region": true } : {})}
                className="text-xs font-semibold tracking-tight text-zinc-800 dark:text-zinc-100"
              >
                ColorDesk Manager
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <div
                className="flex h-7 items-center gap-1.5 rounded-full border border-black/10 bg-black/5 px-2.5 dark:border-white/10 dark:bg-white/8"
                title={ollamaConnected ? "Ollama connected" : "Ollama offline"}
              >
                <span
                  className={`h-2 w-2 rounded-full transition ${
                    ollamaConnected
                      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]"
                      : "bg-amber-400/80"
                  }`}
                />
                <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-200">
                  Ollama
                </span>
              </div>
              <button
                type="button"
                onClick={() => void togglePinned()}
                aria-label="Keep in front"
                aria-pressed={pinned}
                title={
                  pinned
                    ? "Pinned: it stays in front and the header moves it. Press to let it hide again"
                    : "Keep in front, and move it anywhere on the screen"
                }
                className={`flex h-7 w-7 items-center justify-center rounded-full border transition ${
                  pinned
                    ? "border-indigo-500/50 bg-indigo-500/20 text-indigo-600 dark:text-indigo-300"
                    : "border-black/10 bg-black/5 text-zinc-600 hover:bg-black/10 dark:border-white/10 dark:bg-white/8 dark:text-zinc-300 dark:hover:bg-white/15"
                }`}
              >
                {pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={cycleTheme}
                aria-label={`Appearance: ${theme}`}
                title={`Appearance: ${theme}`}
                className="flex h-7 items-center gap-1 rounded-full border border-black/10 bg-black/5 px-2 text-[11px] font-medium text-zinc-700 transition hover:bg-black/10 dark:border-white/10 dark:bg-white/8 dark:text-zinc-200 dark:hover:bg-white/15"
              >
                {theme === "system" && <Monitor className="h-3.5 w-3.5" />}
                {theme === "light" && <Sun className="h-3.5 w-3.5" />}
                {theme === "dark" && <Moon className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={handleHide}
                aria-label="Close popover"
                className="flex h-7 w-7 items-center justify-center rounded-full border border-black/10 bg-black/5 text-zinc-600 transition hover:bg-black/10 dark:border-white/10 dark:bg-white/8 dark:text-zinc-300 dark:hover:bg-white/15"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </header>

          {/* 5-Tab Navigation Bar */}
          <nav
            aria-label="Primary navigation"
            className="mx-3.5 flex items-center justify-between rounded-lg border border-black/8 bg-black/5 p-1 dark:border-white/10 dark:bg-white/5"
          >
            <TabBar
              tabs={TABS}
              active={activeTab}
              onSelect={setActiveTab}
              idPrefix="app"
              panelId="app-panel"
              label="Views"
            />
          </nav>

          {dbError && (
            <div
              role="alert"
              className="mx-3.5 mt-2 flex items-start justify-between gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-700 dark:text-rose-300"
            >
              <span className="min-w-0 break-words">{dbError}</span>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={() => setDbError(null)}
                className="shrink-0 rounded p-0.5 hover:bg-rose-500/15"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* Main Content Stage */}
          <main className="flex-1 overflow-y-auto px-3.5 py-3">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                role="tabpanel"
                id="app-panel"
                aria-labelledby={`app-tab-${activeTab}`}
                tabIndex={0}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ type: "spring", stiffness: 420, damping: 30 }}
                className="h-full"
              >
                <ErrorBoundary scope="view" resetKey={activeTab}>
                  {activeTab === "picker" ? (
                    <PickerView
                      color={picker.pickedColor}
                      stops={picker.stops}
                      angleDeg={picker.angleDeg}
                      activeStopIdx={picker.activeStopIdx}
                      onActiveStopChange={picker.setActiveStopIdx}
                      onAngleChange={picker.changeAngle}
                      onColorChange={picker.handleColorChange}
                      onStopsChange={picker.changeStops}
                      onPickScreenColor={picker.pickScreenColor}
                      onAddStopFromScreen={picker.addStopFromScreen}
                      isSaved={picker.currentSaved}
                      onSaveSwatch={picker.saveCurrentSwatch}
                      onSaveGradient={picker.saveCurrentGradient}
                    />
                  ) : activeTab === "swatches" ? (
                    <SwatchesView
                      onSelectSwatch={(swatch) => {
                        picker.selectSwatch(swatch);
                        setActiveTab("picker");
                      }}
                    />
                  ) : activeTab === "sandbox" ? (
                    <SandboxView
                      sandbox={sandbox}
                      onChange={(next) => setSandbox((prev) => editCurrent(prev, next))}
                      onModeChange={(mode) => setSandbox((prev) => showMode(prev, mode))}
                      onGenerateDark={() => setSandbox(rebuildDark)}
                      onOpenTheme={setSandbox}
                    />
                  ) : activeTab === "extract" ? (
                    <ExtractView
                      session={extraction}
                      ollamaHost={ollamaHost}
                      model={selectedModel}
                      searchMode={searchMode}
                      persona={persona}
                      onApplyToSandbox={(tokens: BrandToken[]) => {
                        const findHex = (role: string, fallback: string) =>
                          findTokenHex(tokens, role, fallback);
                        const card = findHex("card", sandboxPalette.card);
                        // The brand's palette fills both sides: it becomes the light or the dark side by its
                        // surface, and the other side is its twin.
                        setSandbox(
                          createSandbox({
                            ...sandboxPalette,
                            surface: findHex("surface", sandboxPalette.surface),
                            card,
                            text: fixContrastOklch("#F8FAFC", card, 4.5),
                            primary: findHex("primary", sandboxPalette.primary),
                            accent: findHex("accent", sandboxPalette.accent),
                          })
                        );
                        setActiveTab("sandbox");
                      }}
                      onExportTokens={async (tokens: BrandToken[]) => {
                        setDbError(null);
                        try {
                          const infos = await getColorInfoBatch(tokens.map((t) => t.hex));
                          for (const [i, t] of tokens.entries()) {
                            await saveSwatch({
                              hex: t.hex,
                              oklch: infos[i].oklchCss,
                              displayP3: infos[i].displayP3Css,
                              isWideGamut: false,
                              name: t.name,
                              sourceApp: "AI Extract",
                              kind: "solid",
                            });
                          }
                        } catch (err) {
                          reportDbError("export tokens to Swatches", err);
                          return;
                        }
                        setActiveTab("swatches");
                      }}
                    />
                  ) : (
                    <SettingsView
                      ollamaHost={ollamaHost}
                      onOllamaHostChange={ollama.changeHost}
                      ollamaConnected={ollamaConnected}
                      availableModels={ollama.availableModels}
                      selectedModel={selectedModel}
                      onSelectedModelChange={ollama.changeModel}
                      searchMode={searchMode}
                      onSearchModeChange={settings.changeSearchMode}
                      persona={persona}
                      onPersonaChange={settings.changePersona}
                      onPingOllama={() => pingOllama()}
                    />
                  )}
                </ErrorBoundary>
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>
    </MotionConfig>
  );
}
