import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useOllama } from "./useOllama";

const state = vi.hoisted(() => ({
  reply: (() => ({ connected: true, models: [] as string[] })) as (args: unknown) => unknown,
  calls: [] as unknown[],
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (command: string, args: unknown) => {
    if (command !== "check_ollama_health") throw new Error(`unexpected ${command}`);
    state.calls.push(args);
    return state.reply(args);
  }),
}));

beforeEach(() => {
  state.calls = [];
  state.reply = () => ({ connected: true, models: [] });
});

describe("useOllama", () => {
  it("starts disconnected on the default address and model", () => {
    const { result } = renderHook(() => useOllama(vi.fn()));
    expect(result.current.ollamaHost).toBe("http://localhost:11434");
    expect(result.current.ollamaConnected).toBe(false);
    expect(result.current.selectedModel).toBe("qwen2.5:7b");
    expect(result.current.availableModels).toEqual([]);
  });

  it("records what the backend reports and keeps a model that is installed", async () => {
    state.reply = () => ({ connected: true, models: ["llama3.2:3b", "qwen2.5:7b"] });
    const { result } = renderHook(() => useOllama(vi.fn()));
    await act(() => result.current.pingOllama());
    expect(result.current.ollamaConnected).toBe(true);
    expect(result.current.availableModels).toEqual(["llama3.2:3b", "qwen2.5:7b"]);
    expect(result.current.selectedModel).toBe("qwen2.5:7b");
  });

  it("switches to the first installed model when the chosen one is not installed", async () => {
    state.reply = () => ({ connected: true, models: ["mistral:7b"] });
    const { result } = renderHook(() => useOllama(vi.fn()));
    await act(() => result.current.pingOllama());
    expect(result.current.selectedModel).toBe("mistral:7b");
  });

  it("asks at the address it is given, or at the current one", async () => {
    const { result } = renderHook(() => useOllama(vi.fn()));
    await act(() => result.current.pingOllama("http://10.0.0.5:11434"));
    await act(() => result.current.pingOllama());
    expect(state.calls).toEqual([{ host: "http://10.0.0.5:11434" }, { host: "http://localhost:11434" }]);
  });

  it("reports disconnected when the backend fails or is not there", async () => {
    state.reply = () => {
      throw new Error("no backend");
    };
    const { result } = renderHook(() => useOllama(vi.fn()));
    await act(() => result.current.pingOllama());
    expect(result.current.ollamaConnected).toBe(false);
  });

  it("applies saved values and saves each change once", () => {
    const persist = vi.fn();
    const { result } = renderHook(() => useOllama(persist));
    act(() => result.current.applySaved({ ollamaHost: "http://10.0.0.5:11434", selectedModel: "llama3.2:3b" }));
    expect(result.current.ollamaHost).toBe("http://10.0.0.5:11434");
    expect(result.current.selectedModel).toBe("llama3.2:3b");
    expect(persist).not.toHaveBeenCalled(); // loading is not a change

    act(() => result.current.changeHost("http://localhost:1"));
    act(() => result.current.changeModel("qwen2.5:7b"));
    expect(persist.mock.calls).toEqual([
      ["ollamaHost", "http://localhost:1"],
      ["selectedModel", "qwen2.5:7b"],
    ]);
  });
});

it("keeps the saved model during the initial health check", async () => {
  state.reply = () => ({ connected: true, models: ["first", "chosen"] });
  const { result } = renderHook(() => useOllama(vi.fn()));
  await act(async () => {
    result.current.applySaved({ selectedModel: "chosen" });
    await result.current.pingOllama();
  });
  expect(result.current.selectedModel).toBe("chosen");
});

it("ignores a late reply from a previous Ollama host", async () => {
  let finish!: (value: unknown) => void;
  state.reply = () => new Promise(resolve => { finish = resolve; });
  const { result } = renderHook(() => useOllama(vi.fn()));
  const pending = result.current.pingOllama();
  await vi.waitFor(() => expect(state.calls).toHaveLength(1));
  act(() => result.current.changeHost("http://localhost:2222"));
  await act(async () => {
    finish({ connected: true, models: ["wrong"] });
    await pending;
  });
  expect(result.current.ollamaConnected).toBe(false);
  expect(result.current.availableModels).toEqual([]);
});
