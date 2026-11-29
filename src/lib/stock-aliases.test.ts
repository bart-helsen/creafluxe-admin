import { describe, it, expect } from "vitest";
import { matchAlias, normalizeAliasLabel, parseQuantity } from "./stock-aliases";

describe("normalizeAliasLabel", () => {
  it("folds case, spacing, punctuation and the size separator", () => {
    expect(normalizeAliasLabel("Multiplex BERK 3mm – 1220 × 2440")).toBe("multiplex berk 3mm 1220x2440");
    expect(normalizeAliasLabel("multiplex berk 3mm 1220x2440")).toBe("multiplex berk 3mm 1220x2440");
    expect(normalizeAliasLabel("  Multiplex, berk / 3mm  1220*2440 ")).toBe("multiplex berk 3mm 1220x2440");
  });

  it("keeps decimals but drops other dots", () => {
    expect(normalizeAliasLabel("MDF 2,5mm")).toBe("mdf 2.5mm");
    expect(normalizeAliasLabel("Art. nr. 4711.")).toBe("art nr 4711");
  });

  it("keeps accented letters", () => {
    expect(normalizeAliasLabel("Plexiglas® Doré")).toBe("plexiglas doré");
  });

  it("is empty for nothing", () => {
    expect(normalizeAliasLabel(null)).toBe("");
    expect(normalizeAliasLabel(" – ")).toBe("");
  });
});

describe("parseQuantity", () => {
  it("reads Belgian and plain notation without rounding to cents", () => {
    expect(parseQuantity("2,977")).toBe("2.977");
    expect(parseQuantity("2.977")).toBe("2.977");
    expect(parseQuantity("1.250,5")).toBe("1250.5");
    expect(parseQuantity("10")).toBe("10");
    expect(parseQuantity("0,50")).toBe("0.5");
  });

  it("rejects zero, negatives, junk and too many decimals", () => {
    expect(parseQuantity("0")).toBeNull();
    expect(parseQuantity("0,000")).toBeNull();
    expect(parseQuantity("-1")).toBeNull();
    expect(parseQuantity("abc")).toBeNull();
    expect(parseQuantity("")).toBeNull();
    expect(parseQuantity("1,23456")).toBeNull();
    expect(parseQuantity("1,2345")).toBe("1.2345");
    expect(parseQuantity("1,2345", 3)).toBeNull();
  });
});

describe("matchAlias", () => {
  const aliases = [
    { id: "a", normalizedLabel: "multiplex berk 3mm 1220x2440" },
    { id: "b", normalizedLabel: "plexi 3mm wit" },
  ];

  it("finds the alias whatever the spelling", () => {
    expect(matchAlias("Multiplex Berk 3mm 1220 × 2440", aliases)?.id).toBe("a");
    expect(matchAlias("PLEXI 3MM, WIT", aliases)?.id).toBe("b");
  });

  it("finds nothing for new wording or an empty field", () => {
    expect(matchAlias("Multiplex berk 4mm", aliases)).toBeUndefined();
    expect(matchAlias("", aliases)).toBeUndefined();
  });
});
