import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { SettingsView } from "./SettingsView";

function renderSettings(ollamaHost: string, model = "qwen2.5:7b") {
  render(
    <SettingsView
      ollamaHost={ollamaHost}
      onOllamaHostChange={vi.fn()}
      ollamaConnected={false}
      availableModels={[]}
      selectedModel={model}
      onSelectedModelChange={vi.fn()}
      searchMode="offline"
      onSearchModeChange={vi.fn()}
      persona="brand"
      onPersonaChange={vi.fn()}
      onPingOllama={vi.fn(async () => {})}
    />
  );
}

describe("Ollama host check in Settings", () => {
  it.each([
    "http://localhost:11434",
    "http://127.0.0.1:11434",
    "http://[::1]:11434",
    "http://ollama.localhost:11434",
  ])("shows nothing for a host on this computer: %s", (host) => {
    renderSettings(host);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/not on this computer/)).not.toBeInTheDocument();
  });

  it.each(["http://192.168.1.20:11434", "https://ollama.example.com", "http://box.local:11434"])(
    "warns that a remote host receives page text: %s",
    (host) => {
      renderSettings(host);
      expect(screen.getByText(/not on this computer/)).toBeInTheDocument();
      expect(screen.getByText(/text collected from websites/)).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    }
  );

  it.each([
    ["localhost:11434", /start with http/],
    ["ftp://localhost", /start with http/],
    ["http://user:pw@localhost:11434", /username or password/],
    ["http://localhost:11434?x=1", /just a scheme, host and port/],
    ["not a url", /isn't a valid URL/],
    ["", /isn't a valid URL/],
  ])("rejects %j", (host, message) => {
    renderSettings(host);
    expect(screen.getByRole("alert")).toHaveTextContent(message);
  });
});

it("shows the saved custom model while Ollama is offline", () => {
  renderSettings("http://localhost:11434", "gemma:local");
  expect(screen.getByLabelText("Model Selector")).toHaveValue("gemma:local");
});
