import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import App from "./App";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

const HEX6 = /^#[0-9A-Fa-f]{6}$/;

const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
  });

const callsTo = (command: string) =>
  invoke.mock.calls.filter(([name]) => name === command);

describe("typed gradient stop hex is validated before it reaches Rust", () => {
  beforeEach(() => {
    invoke.mockReset();
    invoke.mockImplementation(async (command: string) => {
      if (command === "check_ollama_health") return { connected: false, models: [] };
      if (command === "name_color_offline") return { name: "Mock Name" };
      if (command === "describe_gradient") return "Mock Story";
      return undefined;
    });
  });

  it("sends a valid typed hex to describe_gradient (control: the mock is wired up)", async () => {
    render(<App />);
    await flush();
    invoke.mockClear();

    fireEvent.change(screen.getByLabelText("Stop 1 hex"), {
      target: { value: "#112233" },
    });
    await flush();

    const calls = callsTo("describe_gradient");
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[calls.length - 1][1].startHex).toBe("#112233");
  });

  it("never sends multibyte or partial typed hex to the Rust commands", async () => {
    render(<App />);
    await flush();
    invoke.mockClear();

    const input = screen.getByLabelText("Stop 1 hex");
    for (const typed of ["€€", "aa€a", "#12", "GGGGGG"]) {
      fireEvent.change(input, { target: { value: typed } });
      await flush();
    }

    for (const [, args] of callsTo("describe_gradient")) {
      expect(args.startHex).toMatch(HEX6);
      expect(args.endHex).toMatch(HEX6);
    }
    for (const [, args] of callsTo("name_color_offline")) {
      expect(args.hex).toMatch(HEX6);
    }
  });
});
