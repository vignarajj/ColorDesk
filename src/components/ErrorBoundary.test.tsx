import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ErrorBoundary } from "./ErrorBoundary";

const state = vi.hoisted(() => ({ logged: [] as Array<Record<string, unknown>> }));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (command: string, args: Record<string, unknown>) => {
    if (command === "log_from_ui") state.logged.push(args);
  }),
}));

function Bomb({ explode }: { explode: boolean }) {
  if (explode) throw new Error("render exploded at https://example.test/secret?token=ABC");
  return <p>All good</p>;
}

beforeEach(() => {
  state.logged = [];
  // React reports a caught render error to the console; that noise is expected here.
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

describe("ErrorBoundary", () => {
  it("shows its children when nothing goes wrong", () => {
    render(
      <ErrorBoundary scope="view">
        <Bomb explode={false} />
      </ErrorBoundary>
    );
    expect(screen.getByText("All good")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("replaces a crashed child with a message and recovery buttons, instead of a blank window", () => {
    render(
      <ErrorBoundary scope="view">
        <Bomb explode />
      </ErrorBoundary>
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
    expect(screen.queryByText("All good")).not.toBeInTheDocument();
  });

  it("writes one error line to the log, with the scope, and shows no details to the user", async () => {
    render(
      <ErrorBoundary scope="view">
        <Bomb explode />
      </ErrorBoundary>
    );
    await waitFor(() => expect(state.logged).toHaveLength(1));
    expect(state.logged[0]).toMatchObject({ level: "error", scope: "render-view" });
    expect(String(state.logged[0].message)).toContain("render exploded");
    expect(screen.getByRole("alert")).not.toHaveTextContent("render exploded");
  });

  it("tries the children again when asked, and recovers if they no longer fail", () => {
    function Flaky() {
      const [fixed, setFixed] = useState(false);
      return (
        <>
          <button onClick={() => setFixed(true)}>fix it</button>
          <ErrorBoundary scope="view">
            <Bomb explode={!fixed} />
          </ErrorBoundary>
        </>
      );
    }
    render(<Flaky />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "fix it" }));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("All good")).toBeInTheDocument();
  });

  it("starts fresh when the key it watches changes, so another view is not stuck on the error", () => {
    function Switcher() {
      const [view, setView] = useState("broken");
      return (
        <>
          <button onClick={() => setView("fine")}>switch</button>
          <ErrorBoundary scope="view" resetKey={view}>
            <Bomb explode={view === "broken"} />
          </ErrorBoundary>
        </>
      );
    }
    render(<Switcher />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "switch" }));
    expect(screen.getByText("All good")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("stays on the error when the key has not changed", () => {
    function Rerender() {
      const [, setN] = useState(0);
      return (
        <>
          <button onClick={() => setN((n) => n + 1)}>again</button>
          <ErrorBoundary scope="view" resetKey="same">
            <Bomb explode />
          </ErrorBoundary>
        </>
      );
    }
    render(<Rerender />);
    fireEvent.click(screen.getByRole("button", { name: "again" }));
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});
