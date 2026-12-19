import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { SandboxView } from "./SandboxView";
import { contrastRatio, type SandboxPalette } from "../lib/contrast";
import { createSandbox, showMode } from "../lib/sandbox";

vi.mock("../lib/db", () => ({
  saveComponentTheme: vi.fn(async () => "saved"),
  listThemes: vi.fn(async () => []),
  deleteTheme: vi.fn(async () => {}),
}));

const palette: SandboxPalette = {
  surface: "#F8FAFC",
  card: "#FFFFFF",
  text: "#0F172A",
  primary: "#5E6AD2",
  secondary: "#2A9D8F",
  accent: "#F97316",
};

const renderSandbox = (p: SandboxPalette, mode: "light" | "dark" = "light") => {
  const onChange = vi.fn();
  const onModeChange = vi.fn();
  const onGenerateDark = vi.fn();
  const onOpenTheme = vi.fn();
  // The palette under test is the one on screen, on the side given.
  const state = createSandbox(p);
  const sandbox = mode === state.mode ? state : showMode({ ...state, [mode]: p }, mode);
  render(
    <SandboxView
      sandbox={sandbox}
      onChange={onChange}
      onModeChange={onModeChange}
      onGenerateDark={onGenerateDark}
      onOpenTheme={onOpenTheme}
    />
  );
  return Object.assign(onChange, { onModeChange, onGenerateDark, onOpenTheme });
};

describe("Sandbox buttons", () => {
  it("uses white text on a dark primary and black on a light one", () => {
    renderSandbox({ ...palette, primary: "#1E3A8A" });
    expect(screen.getByRole("button", { name: "Primary" })).toHaveStyle({ color: "#FFFFFF" });
  });

  it("switches to black text when the primary is light", () => {
    renderSandbox({ ...palette, primary: "#FACC15" });
    expect(screen.getByRole("button", { name: "Primary" })).toHaveStyle({ color: "#000000" });
  });
});

describe("Sandbox actions", () => {
  it("Fix Contrast changes only the text, to a color that meets 4.5:1", () => {
    const weak = { ...palette, text: "#94A3B8" };
    const onChange = renderSandbox(weak);
    fireEvent.click(screen.getByRole("button", { name: "Fix Contrast" }));
    const next = onChange.mock.calls[0][0] as SandboxPalette;
    expect({ ...next, text: weak.text }).toEqual(weak);
    expect(contrastRatio(next.text, next.card, 4.5).passes).toBe(true);
  });

  it("Shuffle Roles applies an accessible reassignment", () => {
    const onChange = renderSandbox({ ...palette, accent: "#CA6810" });
    fireEvent.click(screen.getByRole("button", { name: "Shuffle Roles" }));
    const next = onChange.mock.calls[0][0] as SandboxPalette;
    expect(next).not.toEqual({ ...palette, accent: "#CA6810" });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("says so, and changes nothing, when no reassignment is accessible", () => {
    const faint = { ...palette, primary: "#FDE68A", secondary: "#FEF08A", accent: "#FEF9C3" };
    const onChange = renderSandbox(faint);
    fireEvent.click(screen.getByRole("button", { name: "Shuffle Roles" }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(/No accessible shuffle/);
  });

  it("Generate Dark Twin asks for the dark side to be rebuilt, and changes no palette itself", () => {
    const onChange = renderSandbox(palette);
    fireEvent.click(screen.getByRole("button", { name: "Generate Dark Twin" }));
    expect(onChange.onGenerateDark).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("Sandbox light and dark switch", () => {
  it("shows which side is on screen", () => {
    renderSandbox(palette, "dark");
    expect(screen.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Light" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByTestId("sandbox")).toHaveAttribute("data-mode", "dark");
  });

  it("asks to switch to the other side, and not to the side already shown", () => {
    const onChange = renderSandbox(palette, "light");
    fireEvent.click(screen.getByRole("button", { name: "Light" }));
    expect(onChange.onModeChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Dark" }));
    expect(onChange.onModeChange).toHaveBeenCalledWith("dark");
  });

  it("paints the sandbox with the palette it was given", () => {
    renderSandbox({ ...palette, surface: "#0B0D12", text: "#F8FAFC" }, "dark");
    expect(screen.getByTestId("sandbox")).toHaveStyle({ backgroundColor: "#0B0D12", color: "#F8FAFC" });
  });

  it("does not take its button colors from the app theme, so they stay readable on either side", () => {
    renderSandbox(palette, "light");
    const markup = screen.getByTestId("sandbox").innerHTML;
    expect(markup).not.toMatch(/dark:/);
  });
});

describe("Sandbox says what it is and what each part does", () => {
  it("opens with a sentence saying what the sandbox is for", () => {
    renderSandbox(palette);
    expect(screen.getByText(/Try your colors on real buttons, a card and a chart/)).toBeInTheDocument();
  });

  it("names each of the six colors, says what it is used for, and shows its hex", () => {
    renderSandbox(palette);
    const expected = {
      surface: ["Surface", "Page background", "#F8FAFC"],
      card: ["Card", "Panels on the page", "#FFFFFF"],
      text: ["Text", "Writing on cards", "#0F172A"],
      primary: ["Primary", "Main buttons", "#5E6AD2"],
      secondary: ["Secondary", "Supporting color", "#2A9D8F"],
      accent: ["Accent", "Highlights", "#F97316"],
    } as const;
    for (const [role, [name, use, hex]] of Object.entries(expected)) {
      const chip = within(screen.getByTestId(`color-${role}`));
      expect(chip.getByText(name)).toBeInTheDocument();
      expect(chip.getByText(use)).toBeInTheDocument();
      expect(chip.getByText(hex)).toBeInTheDocument();
    }
  });

  it("says which colors both sides share", () => {
    renderSandbox(palette);
    expect(screen.getByText(/Primary, secondary and accent are shared by Light and Dark/)).toBeInTheDocument();
  });

  it("lets every one of the six colors be edited, not only the brand three", () => {
    const onChange = renderSandbox(palette);
    for (const role of ["surface", "card", "text", "primary", "secondary", "accent"]) {
      fireEvent.change(screen.getByLabelText(`Edit ${role} color`), { target: { value: "#101010" } });
      expect(onChange).toHaveBeenLastCalledWith({ ...palette, [role]: "#101010" });
    }
  });

  it("uses plain names for the parts of the preview", () => {
    renderSandbox(palette);
    for (const title of ["Buttons", "Card and status labels", "Chart", "Text contrast"]) {
      expect(screen.getByText(title)).toBeInTheDocument();
    }
    expect(screen.queryByText("Glassmorphism Card")).not.toBeInTheDocument();
    expect(screen.queryByText("Data Visualization")).not.toBeInTheDocument();
  });

  it("explains the contrast score in words", () => {
    renderSandbox(palette);
    expect(screen.getByText(/Text on the card\. WCAG AA requires 4.5:1 for normal text/)).toBeInTheDocument();
  });

  it("describes what Shuffle Roles and Generate Dark Twin will do before they are pressed", () => {
    renderSandbox(palette);
    expect(screen.getByRole("button", { name: "Shuffle Roles" })).toHaveAccessibleDescription(
      /Swaps primary, secondary and accent/
    );
    expect(screen.getByRole("button", { name: "Generate Dark Twin" })).toHaveAccessibleDescription(
      /Builds the dark side from the light side/
    );
  });

  it("says what the save and copy buttons do in words, not only with icons", () => {
    renderSandbox(palette);
    expect(screen.getByRole("button", { name: "Save theme" })).toHaveTextContent("Save theme");
    expect(screen.getByRole("button", { name: "Copy CSS" })).toHaveTextContent("Copy CSS");
  });
});
