import { KeyboardEvent, useRef } from "react";
import { motion } from "motion/react";

export interface TabItem<T extends string> {
  readonly id: T;
  readonly label: string;
}

interface TabBarProps<T extends string> {
  tabs: readonly TabItem<T>[];
  active: T;
  onSelect: (id: T) => void;
  /** Gives each tab the id `${idPrefix}-tab-${id}`, which the panel names itself by. */
  idPrefix: string;
  /** The id of the tab panel the tabs control. */
  panelId: string;
  label: string;
}

/**
 * A row of tabs that follows the WAI-ARIA tabs pattern: one tab is in the tab order, the arrow keys
 * move between tabs (wrapping around) and select the one they reach, and Home and End jump to the
 * ends.
 */
export function TabBar<T extends string>({ tabs, active, onSelect, idPrefix, panelId, label }: TabBarProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const moveTo = (index: number) => {
    const next = (index + tabs.length) % tabs.length;
    onSelect(tabs[next].id);
    refs.current[next]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    switch (event.key) {
      case "ArrowRight":
        moveTo(index + 1);
        break;
      case "ArrowLeft":
        moveTo(index - 1);
        break;
      case "Home":
        moveTo(0);
        break;
      case "End":
        moveTo(tabs.length - 1);
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  return (
    <div role="tablist" aria-label={label} className="flex w-full items-center justify-between">
      {tabs.map((tab, index) => {
        const selected = active === tab.id;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${tab.id}`}
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(tab.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={`relative rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
              selected
                ? "text-zinc-950 dark:text-white"
                : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
          >
            {selected && (
              <motion.span
                layoutId="active-tab-pill"
                transition={{ type: "spring", stiffness: 450, damping: 32 }}
                className="absolute inset-0 rounded-md bg-white shadow-sm dark:bg-white/15"
              />
            )}
            <span className="relative z-10">{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}
