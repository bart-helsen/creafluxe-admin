// Sheet sizes for materials tracked in m² (plywood, MDF, HDF, plexiglas, ...).
// Suppliers write a sheet size in many ways — "1220x2440", "122 × 244 cm",
// "600 mm x 400 mm", "1,22x2,44 m" — in the article name for stock sheets or
// in the description for custom-cut ones. These helpers find such sizes in free
// text and turn them into m² per sheet. Shared by server and client code, so
// no Prisma / server imports here.

/** Is this material unit an area (so a sheet size can be converted)? */
export function isAreaUnit(unit: string | null | undefined): boolean {
  if (!unit) return false;
  return /^(m²|m2|m\^2|sqm|vierkante ?meters?)$/i.test(unit.trim());
}

export interface SheetSize {
  widthMm: number;
  heightMm: number;
  /** m² of one sheet, as a canonical decimal string with up to 4 decimals. */
  areaM2: string;
  /** No unit was written; mm / cm / m was guessed from the numbers. */
  unitGuessed: boolean;
  /** The text the size was read from, e.g. "122 × 244 cm". */
  source: string;
}

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
const UNIT = String.raw`(mm|cm|m)\b`;
const SEP = String.raw`\s*[x×*]\s*`;
// Two dimensions, each optionally followed by a unit.
const SIZE_RE = new RegExp(`${NUM}\\s*(?:${UNIT})?${SEP}${NUM}\\s*(?:${UNIT})?`, "gi");
// Three dimensions (a box, "35x25x18cm"): not a sheet, skipped.
const BOX_RE = new RegExp(`${NUM}\\s*(?:${UNIT})?${SEP}${NUM}\\s*(?:${UNIT})?${SEP}${NUM}\\s*(?:${UNIT})?`, "gi");

const MM_PER: Record<string, number> = { mm: 1, cm: 10, m: 1000 };

function num(s: string): number {
  return Number(s.replace(",", "."));
}

/**
 * m² of a sheet, rounded half-up to 4 decimals with trailing zeros dropped:
 * 1220 × 2440 → "2.9768". Integer maths in 0.1 mm, so no float surprises.
 */
function areaString(widthMm: number, heightMm: number): string {
  const tenths = Math.round(widthMm * 10) * Math.round(heightMm * 10); // in 0.01 mm²
  const q = Math.floor((tenths + 5_000) / 10_000); // in 0.0001 m²
  const int = Math.floor(q / 10_000);
  const frac = String(q % 10_000).padStart(4, "0").replace(/0+$/, "");
  return frac ? `${int}.${frac}` : String(int);
}

/** No unit written: big numbers are mm, small ones metres, the rest cm. */
function guessUnit(a: number, b: number): string {
  const max = Math.max(a, b);
  if (max >= 100) return "mm";
  if (max <= 5) return "m";
  return "cm";
}

/**
 * Every sheet size in a text, in order, without duplicates. Box sizes (three
 * dimensions) and implausible values are ignored.
 */
export function parseSheetSizes(text: string | null | undefined): SheetSize[] {
  if (!text) return [];
  const clean = text.replace(BOX_RE, " ");
  const out: SheetSize[] = [];
  for (const m of clean.matchAll(SIZE_RE)) {
    const [source, aRaw, unitA, bRaw, unitB] = m;
    const a = num(aRaw);
    const b = num(bRaw);
    const written = (unitB ?? unitA)?.toLowerCase();
    const unit = written ?? guessUnit(a, b);
    // "600 mm x 40 cm" is rare; each side uses its own unit when both are given.
    const widthMm = a * MM_PER[(unitA ?? unit).toLowerCase()];
    const heightMm = b * MM_PER[(unitB ?? unit).toLowerCase()];
    if (widthMm < 1 || heightMm < 1 || widthMm > 10_000 || heightMm > 10_000) continue;
    if (out.some((s) => s.widthMm === widthMm && s.heightMm === heightMm)) continue;
    out.push({
      widthMm,
      heightMm,
      areaM2: areaString(widthMm, heightMm),
      unitGuessed: !written,
      source: source.trim(),
    });
  }
  return out;
}

/** "1220 × 2440 mm" */
export function formatSheetSize(s: Pick<SheetSize, "widthMm" | "heightMm">): string {
  const f = (n: number) => String(Number(n.toFixed(1))).replace(".", ",");
  return `${f(s.widthMm)} × ${f(s.heightMm)} mm`;
}
