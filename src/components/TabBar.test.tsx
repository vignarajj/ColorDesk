import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { TabBar } from "./TabBar";

const tabs = [
  { id: "one", label: "One" },
  { id: "two", label: "Two" },
  { id: "three", label: "Three" },
] as const;

function Harness({ onSelect = vi.fn() }: { onSelect?: (id: string) => void }) {
  const [active, setActive] = useState<(typeof tabs)[number]["id"]>("one");
  return (
    <TabBar
      tabs={tabs}
      active={active}
      onSelect={(id) => {
        onSelect(id);
        setActive(id);
      }}
      idPrefix="t"
      panelId="t-panel"
      label="Sections"
    />
  );
}

const tab = (name: string) => screen.getByRole("tab", { name });

describe("TabBar semantics", () => {
  it("is a labelled tablist of tabs, exactly one of them selected", () => {
    render(<Harness />);
    expect(screen.getByRole("tablist", { name: "Sections" })).toBeInTheDocument();
    expect(screen.getAllByRole("tab")).toHaveLength(3);
    expect(tab("One")).toHaveAttribute("aria-selected", "true");
    expect(tab("Two")).toHaveAttribute("aria-selected", "false");
    expect(tab("Three")).toHaveAttribute("aria-selected", "false");
  });

  it("points every tab at its panel and gives it an id the panel can name", () => {
    render(<Harness />);
    for (const t of screen.getAllByRole("tab")) expect(t).toHaveAttribute("aria-controls", "t-panel");
    expect(tab("Two")).toHaveAttribute("id", "t-tab-two");
  });

  it("puts only the selected tab in the tab order (roving tabindex)", () => {
    render(<Harness />);
    expect(tab("One")).toHaveAttribute("tabindex", "0");
    expect(tab("Two")).toHaveAttribute("tabindex", "-1");
    fireEvent.click(tab("Two"));
    expect(tab("Two")).toHaveAttribute("tabindex", "0");
    expect(tab("One")).toHaveAttribute("tabindex", "-1");
  });

  it("selects a tab when it is clicked", () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    fireEvent.click(tab("Three"));
    expect(onSelect).toHaveBeenCalledWith("three");
    expect(tab("Three")).toHaveAttribute("aria-selected", "true");
  });
});

describe("TabBar keyboard", () => {
  it("moves to the next and previous tab with the arrow keys, wrapping around, and focuses it", () => {
    render(<Harness />);
    tab("One").focus();
    fireEvent.keyDown(tab("One"), { key: "ArrowRight" });
    expect(tab("Two")).toHaveAttribute("aria-selected", "true");
    expect(tab("Two")).toHaveFocus();

    fireEvent.keyDown(tab("Two"), { key: "ArrowRight" });
    fireEvent.keyDown(tab("Three"), { key: "ArrowRight" }); // wraps to the first
    expect(tab("One")).toHaveAttribute("aria-selected", "true");
    expect(tab("One")).toHaveFocus();

    fireEvent.keyDown(tab("One"), { key: "ArrowLeft" }); // wraps to the last
    expect(tab("Three")).toHaveAttribute("aria-selected", "true");
    expect(tab("Three")).toHaveFocus();
  });

  it("jumps to the first and last tab with Home and End", () => {
    render(<Harness />);
    fireEvent.keyDown(tab("One"), { key: "End" });
    expect(tab("Three")).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(tab("Three"), { key: "Home" });
    expect(tab("One")).toHaveAttribute("aria-selected", "true");
  });

  it("ignores other keys and keys pressed with a modifier", () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    for (const key of ["a", "Enter", "ArrowDown", "Tab"]) fireEvent.keyDown(tab("One"), { key });
    fireEvent.keyDown(tab("One"), { key: "ArrowRight", metaKey: true });
    fireEvent.keyDown(tab("One"), { key: "ArrowRight", altKey: true });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("does not let the page scroll on the keys it handles", () => {
    render(<Harness />);
    const notPrevented = fireEvent.keyDown(tab("One"), { key: "ArrowRight" });
    expect(notPrevented).toBe(false); // preventDefault was called
  });
});
