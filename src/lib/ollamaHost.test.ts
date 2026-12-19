import { describe, expect, it } from "vitest";
import { checkOllamaHost } from "./ollamaHost";

describe("checkOllamaHost", () => {
  it("accepts the default and other local hosts without a warning", () => {
    for (const host of ["http://localhost:11434", " http://127.0.0.1:11434/ ", "http://127.1:11434", "http://[::1]:11434", "http://a.localhost"]) {
      expect(checkOllamaHost(host), host).toEqual({});
    }
  });

  it("warns about any other host", () => {
    for (const host of ["http://192.168.1.2:11434", "https://ollama.example.com", "http://box.local", "http://10.0.0.1", "http://[fd00::1]:11434"]) {
      expect(checkOllamaHost(host).warning, host).toMatch(/not on this computer/);
      expect(checkOllamaHost(host).error, host).toBeUndefined();
    }
  });

  it("matches the backend's rules for what is invalid", () => {
    const bad = ["", "   ", "localhost:11434", "ftp://x", "file:///x", "javascript:alert(1)", "http://", "not a url", "http://u:p@localhost", "http://u@localhost", "http://localhost?x=1", "http://localhost#f"];
    for (const host of bad) expect(checkOllamaHost(host).error, JSON.stringify(host)).toBeTruthy();
  });

  it("does not treat a look-alike name as local", () => {
    for (const host of ["http://localhost.evil.com", "http://127.0.0.1.evil.com", "http://notlocalhost"]) {
      expect(checkOllamaHost(host).warning, host).toBeTruthy();
    }
  });
});
