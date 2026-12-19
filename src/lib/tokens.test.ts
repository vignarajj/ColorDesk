import { describe, expect, it } from "vitest";
import { vi } from "vitest";
import { exportTokens, parseImportedTokens, parseImportedTokensWithWarnings, renderSwatchCardDataUrl } from "./tokens";

describe("Universal Import / Export Hub", () => {
  const sample = [
    { name: "persian-green", hex: "#00A389" },
    { name: "primary-indigo", hex: "#5E6AD2" },
  ];

  it("round-trips CSS :root, Tailwind v4 @theme, and W3C Design Token JSON", () => {
    for (const fmt of ["css", "tailwind-v4", "w3c-json"] as const) {
      const exported = exportTokens(sample, fmt);
      const reimported = parseImportedTokens(exported);
      expect(reimported).toEqual(sample);
    }
  });

  it("generates valid SwiftUI and Flutter color extensions", () => {
    const swift = exportTokens(sample, "swiftui");
    expect(swift).toContain("extension Color");
    expect(swift).toContain("static let persianGreen = Color(");

    const flutter = exportTokens(sample, "flutter");
    expect(flutter).toContain("class AppColors");
    expect(flutter).toContain("Color(0xFF00A389)");
  });
});

const tok = (name: string, hex = "#112233") => ({ name, hex });

describe("generated identifiers are valid code", () => {
  it("prefixes a name that starts with a digit", () => {
    const swift = exportTokens([tok("500"), tok("2x-blue")], "swiftui");
    expect(swift).toContain("static let color500 =");
    expect(swift).toContain("static let color2xBlue =");
    const flutter = exportTokens([tok("500"), tok("2x-blue")], "flutter");
    expect(flutter).toContain("static const Color color500 =");
    expect(flutter).toContain("static const Color color2xBlue =");
  });

  it("does not use a reserved word as a name", () => {
    const swift = exportTokens([tok("default"), tok("class"), tok("self"), tok("in"), tok("static")], "swiftui");
    for (const word of ["default", "class", "self", "in", "static"]) {
      expect(swift, word).not.toMatch(new RegExp(`static let ${word} =`));
      expect(swift, word).toContain(`static let ${word}Color =`);
    }
    const flutter = exportTokens([tok("default"), tok("class"), tok("new"), tok("var"), tok("final")], "flutter");
    for (const word of ["default", "class", "new", "var", "final"]) {
      expect(flutter, word).not.toMatch(new RegExp(`Color ${word} =`));
      expect(flutter, word).toContain(`Color ${word}Color =`);
    }
  });

  it("only escapes words that are reserved in that language", () => {
    // `get` is a Dart keyword, `fallthrough` a Swift one.
    expect(exportTokens([tok("get")], "swiftui")).toContain("static let get =");
    expect(exportTokens([tok("get")], "flutter")).toContain("Color getColor =");
    expect(exportTokens([tok("fallthrough")], "flutter")).toContain("Color fallthrough =");
    expect(exportTokens([tok("fallthrough")], "swiftui")).toContain("static let fallthroughColor =");
  });

  it("falls back to a usable name when nothing survives sanitising", () => {
    expect(exportTokens([tok("日本語")], "swiftui")).toContain("static let color =");
    expect(exportTokens([tok("---")], "flutter")).toContain("Color color =");
  });
});

describe("duplicate names", () => {
  const dupes = [tok("Brand Blue", "#111111"), tok("brand-blue", "#222222"), tok("BRAND_BLUE", "#333333")];

  it("get a numeric suffix in every format", () => {
    expect(exportTokens(dupes, "css")).toContain("--brand-blue: #111111;\n  --brand-blue-2: #222222;\n  --brand-blue-3: #333333;");
    expect(exportTokens(dupes, "tailwind-v4")).toContain("--color-brand-blue-2: #222222;");
    expect(exportTokens(dupes, "swiftui")).toMatch(/brandBlue = .*\n.*brandBlue2 = .*\n.*brandBlue3 = /);
    expect(exportTokens(dupes, "flutter")).toMatch(/brandBlue = .*\n.*brandBlue2 = .*\n.*brandBlue3 = /);
  });

  it("keep every color in the W3C JSON instead of overwriting a key", () => {
    const json = JSON.parse(exportTokens(dupes, "w3c-json")) as Record<string, { $value: string }>;
    expect(Object.keys(json)).toEqual(["brand-blue", "brand-blue-2", "brand-blue-3"]);
    expect(Object.values(json).map((v) => v.$value)).toEqual(["#111111", "#222222", "#333333"]);
  });

  it("round-trip through CSS without losing a color", () => {
    const back = parseImportedTokens(exportTokens(dupes, "css"));
    expect(back.map((t) => t.hex)).toEqual(["#111111", "#222222", "#333333"]);
    expect(new Set(back.map((t) => t.name)).size).toBe(3);
  });

  it("never produce two identical names, even when a suffixed name already exists", () => {
    const names = [tok("a"), tok("a"), tok("a-2"), tok("a 2"), tok("a")];
    for (const format of ["css", "tailwind-v4", "w3c-json", "swiftui", "flutter"] as const) {
      const out = exportTokens(names, format);
      const found =
        format === "w3c-json"
          ? Object.keys(JSON.parse(out) as object)
          : [...out.matchAll(format === "swiftui" ? /static let (\w+) =/g : format === "flutter" ? /Color (\w+) =/g : /--([\w-]+):/g)].map((m) => m[1]);
      expect(found.length, format).toBe(5);
      expect(new Set(found).size, format).toBe(5);
    }
  });
});

describe("importing colors", () => {
  it("accepts #RGB and expands it", () => {
    const { tokens, warnings } = parseImportedTokensWithWarnings(":root { --a: #abc; --b: #0F0; }");
    expect(tokens).toEqual([tok("a", "#AABBCC"), tok("b", "#00FF00")]);
    expect(warnings).toEqual([]);
  });

  it("strips alpha from 8-digit and 4-digit hex and says so", () => {
    const { tokens, warnings } = parseImportedTokensWithWarnings(":root { --glass: #11223344; --tint: #f0a8; }");
    expect(tokens).toEqual([tok("glass", "#112233"), tok("tint", "#FF00AA")]);
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toMatch(/glass.*alpha/i);
    expect(warnings[1]).toMatch(/tint.*alpha/i);
  });

  it("skips a value that is not a hex color and says so", () => {
    const { tokens, warnings } = parseImportedTokensWithWarnings(":root { --ok: #123456; --bad: #12345; --worse: #1234567; }");
    expect(tokens).toEqual([tok("ok", "#123456")]);
    expect(warnings).toHaveLength(2);
    expect(warnings.join(" ")).toMatch(/bad/);
    expect(warnings.join(" ")).toMatch(/worse/);
  });

  it("handles short hex and alpha in W3C JSON and arrays too", () => {
    const json = JSON.stringify({ brand: { $value: "#abc", $type: "color" }, glass: { $value: "#11223344" } });
    const { tokens, warnings } = parseImportedTokensWithWarnings(json);
    expect(tokens).toEqual([tok("brand", "#AABBCC"), tok("glass", "#112233")]);
    expect(warnings).toHaveLength(1);
    expect(parseImportedTokens(JSON.stringify([{ name: "x", hex: "#fff" }]))).toEqual([tok("x", "#FFFFFF")]);
  });

  it("reads a bare list of short colors, but not numbers in prose", () => {
    expect(parseImportedTokens("#fff #000").map((t) => t.hex)).toEqual(["#FFFFFF", "#000000"]);
    expect(parseImportedTokens("Fixed in issue #123 and PR #404 yesterday")).toEqual([]);
    expect(parseImportedTokens("Use #FF8800 here, see issue #123").map((t) => t.hex)).toEqual(["#FF8800"]);
  });

  it("keeps the plain 6-digit behavior", () => {
    expect(parseImportedTokensWithWarnings(":root { --a: #00A389; }")).toEqual({
      tokens: [tok("a", "#00A389")],
      warnings: [],
    });
  });
});

describe("the PNG swatch card", () => {
  function stubCanvas() {
    const text: string[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillStyle: "",
      font: "",
      textAlign: "",
      fillRect: vi.fn(),
      fillText: (value: string) => text.push(value),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,AAAA");
    return text;
  }

  it("says how many swatches did not fit instead of dropping them silently", () => {
    const text = stubCanvas();
    const many = Array.from({ length: 8 }, (_, i) => tok(`c${i}`, "#112233"));
    expect(renderSwatchCardDataUrl(many)).toBe("data:image/png;base64,AAAA");
    expect(text).toContain("+3 more");
    expect(text.filter((t) => t.startsWith("#"))).toHaveLength(5);
    vi.restoreAllMocks();
  });

  it("shows no count when everything fits", () => {
    const text = stubCanvas();
    renderSwatchCardDataUrl(Array.from({ length: 5 }, (_, i) => tok(`c${i}`)));
    expect(text.some((t) => t.includes("more"))).toBe(false);
    vi.restoreAllMocks();
  });
});
