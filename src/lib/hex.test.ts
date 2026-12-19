import { describe, expect, it } from "vitest";
import { isHex6 } from "./hex";

describe("isHex6", () => {
  it("accepts full #RRGGBB values in either case", () => {
    expect(isHex6("#00A389")).toBe(true);
    expect(isHex6("#ffffff")).toBe(true);
    expect(isHex6("#0b0D12")).toBe(true);
  });

  it("rejects partial, unprefixed, over-long, non-hex and multibyte input", () => {
    for (const bad of ["", "#", "#12", "00A389", "#00A3890", "#GGGGGG", "€€", "aa€a", " #00A389"]) {
      expect(isHex6(bad), `expected ${JSON.stringify(bad)} to be rejected`).toBe(false);
    }
  });
});
