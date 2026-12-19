import { useRef, useState } from "react";

/**
 * The local Ollama connection: its address, whether it answered, the models it has, and the model
 * chosen. `persist` saves the address and the model (see useSettings).
 */
export function useOllama(persist: (key: string, value: string) => void) {
  const healthRequest = useRef(0);
  const [ollamaHost, setOllamaHost] = useState("http://localhost:11434");
  const [ollamaConnected, setOllamaConnected] = useState(false);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [selectedModel, setSelectedModel] = useState("qwen2.5:7b");

  /** Asks the backend whether Ollama answers at `hostOverride` (or the current address). */
  const pingOllama = async (hostOverride?: string) => {
    const request = ++healthRequest.current;
    const targetHost = hostOverride ?? ollamaHost;
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const status = await invoke<{ connected: boolean; models: string[] }>(
        "check_ollama_health",
        { host: targetHost }
      );
      if (request !== healthRequest.current) return;
      setOllamaConnected(status.connected);
      setAvailableModels(status.connected ? status.models : []);
      if (status.connected && status.models.length > 0) {
        setSelectedModel(current => status.models.includes(current) ? current : status.models[0]);
      }
    } catch {
      if (request !== healthRequest.current) return;
      setAvailableModels([]);
      setOllamaConnected(false);
    }
  };

  /** Applies the saved address and model. */
  const applySaved = (saved: Record<string, string>) => {
    if (saved.ollamaHost) setOllamaHost(saved.ollamaHost);
    if (saved.selectedModel) setSelectedModel(saved.selectedModel);
  };

  const changeHost = (host: string) => {
    healthRequest.current++;
    setOllamaConnected(false);
    setAvailableModels([]);
    setOllamaHost(host);
    persist("ollamaHost", host);
  };

  const changeModel = (model: string) => {
    setSelectedModel(model);
    persist("selectedModel", model);
  };

  return {
    ollamaHost,
    ollamaConnected,
    availableModels,
    selectedModel,
    pingOllama,
    applySaved,
    changeHost,
    changeModel,
  };
}
