import { describe, it, expect } from "vitest";
import { formatSheetSize, isAreaUnit, parseSheetSizes } from "./sheet-size";

const first = (text: string) => parseSheetSizes(text)[0];

describe("parseSheetSizes", () => {
  it("reads a stock sheet size from an article name (mm by default)", () => {
    expect(first("Multiplex berk 3mm 1220x2440")).toMatchObject({
      widthMm: 1220,
      heightMm: 2440,
      areaM2: "2.9768",
      unitGuessed: true,
    });
  });

  it("does not mistake the thickness for a size", () => {
    expect(parseSheetSizes("MDF 3mm")).toEqual([]);
    expect(first("Plexiglas 5 mm 600 x 400 mm")).toMatchObject({ widthMm: 600, heightMm: 400, areaM2: "0.24" });
  });

  it("handles cm, m, decimals and other separators", () => {
    expect(first("op maat 60 × 40 cm")).toMatchObject({ widthMm: 600, heightMm: 400, unitGuessed: false });
    expect(first("1,22x2,44 m")).toMatchObject({ widthMm: 1220, heightMm: 2440, areaM2: "2.9768" });
    expect(first("122,5*61cm")).toMatchObject({ widthMm: 1225, heightMm: 610, areaM2: "0.7473" });
    expect(first("600mm x 400mm")).toMatchObject({ widthMm: 600, heightMm: 400, unitGuessed: false });
  });

  it("guesses the unit from the numbers when none is written", () => {
    expect(first("formaat 60x40")).toMatchObject({ widthMm: 600, heightMm: 400, unitGuessed: true });
    expect(first("plaat 1.22 x 2.44")).toMatchObject({ widthMm: 1220, heightMm: 2440 });
  });

  it("skips box sizes (three dimensions) and finds every sheet size once", () => {
    expect(parseSheetSizes("Houten doos 35x25x18cm")).toEqual([]);
    const sizes = parseSheetSizes("Plaat 1220x2440, gezaagd op 600x400 mm; 600 x 400 mm");
    expect(sizes.map(formatSheetSize)).toEqual(["1220 × 2440 mm", "600 × 400 mm"]);
  });

  it("is empty for nothing or nonsense", () => {
    expect(parseSheetSizes(null)).toEqual([]);
    expect(parseSheetSizes("2 x")).toEqual([]);
    expect(parseSheetSizes("0x0")).toEqual([]);
  });
});

describe("isAreaUnit", () => {
  it("recognises the ways m² is written", () => {
    for (const u of ["m²", "m2", "M2", " m² ", "vierkante meter"]) expect(isAreaUnit(u)).toBe(true);
    for (const u of ["m", "stuk", "plaat", "", null]) expect(isAreaUnit(u)).toBe(false);
  });
});
