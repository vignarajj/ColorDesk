import { describe, expect, it } from "vitest";
import { findTokenHex, normalizeToken, type BrandToken } from "./brandTokens";

const token = (role: string, name: string, hex = "#112233"): BrandToken => ({ role, name, hex });

describe("a token whose name and role were swapped by the model", () => {
  it("is put right: the role is the one of the four, the name is what the model wrote as the role", () => {
    expect(normalizeToken(token("Background_Dark_Primary", "Surface", "#0A0B0C"))).toEqual(
      token("Surface", "Background_Dark_Primary", "#0A0B0C")
    );
  });

  it("is recognised whatever the case or spacing, and written with the proper case", () => {
    expect(normalizeToken(token("brand blue", " primary "))).toEqual(token("Primary", "brand blue"));
  });

  it("is left alone when the role is already one of the four", () => {
    const fine = token("Card", "Panel");
    expect(normalizeToken(fine)).toBe(fine);
  });

  it("is left alone when both the role and the name are one of the four", () => {
    const both = token("Primary", "Accent");
    expect(normalizeToken(both)).toBe(both);
  });

  it("is left alone when neither is one of the four", () => {
    const other = token("Border", "Hairline");
    expect(normalizeToken(other)).toBe(other);
  });

  it("keeps the color", () => {
    expect(normalizeToken(token("x", "Accent", "#ABCDEF")).hex).toBe("#ABCDEF");
  });
});

describe("finding the color for a sandbox role", () => {
  it("prefers a token whose role is exactly the one asked for over one that only mentions it", () => {
    const tokens = [token("Background_Dark_Primary", "Night", "#111111"), token("Primary", "Ink", "#222222")];
    expect(findTokenHex(tokens, "primary", "#999999")).toBe("#222222");
  });

  it("falls back to a role that mentions it, then to the fallback", () => {
    const tokens = [token("Brand Primary", "Ink", "#222222")];
    expect(findTokenHex(tokens, "primary", "#999999")).toBe("#222222");
    expect(findTokenHex(tokens, "card", "#999999")).toBe("#999999");
  });

  it("ignores case", () => {
    expect(findTokenHex([token("SURFACE", "Night", "#0A0B0C")], "surface", "#999999")).toBe("#0A0B0C");
  });
});
