// Supplier item aliases: how a supplier names an item on its invoices, mapped
// to one of your materials. Shared by the server and the stock form on a
// purchase invoice, so this file stays free of Prisma / server imports.

/**
 * The match key for a supplier's wording: lower-case, accents kept, spacing
 * and punctuation folded, and "×" / "*" between numbers read as "x". So
 * "Multiplex BERK 3mm – 1220 × 2440" and "multiplex berk 3mm 1220x2440" match.
 */
export function normalizeAliasLabel(label: string | null | undefined): string {
  if (!label) return "";
  return label
    .toLowerCase()
    .normalize("NFC")
    .replace(/(\d)\s*[×x*]\s*(?=\d)/g, "$1x")
    .replace(/(\d)[,](?=\d)/g, "$1.")
    .replace(/[^\p{L}\p{N}.]+/gu, " ")
    .replace(/\.(?!\d)|(?<!\d)\./g, " ") // keep only decimal points
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parse a positive quantity or conversion factor typed the Belgian way
 * ("2,977", "1.250,5") or plain ("2.977"). Unlike parseAmount it keeps up to
 * `maxDecimals` decimals instead of rounding to cents. Returns a canonical
 * "2.977" string, or null when it isn't a positive number.
 */
export function parseQuantity(input: string | null | undefined, maxDecimals = 4): string | null {
  if (input == null) return null;
  let s = String(input).trim().replace(/[\s  ']/g, "");
  if (!s) return null;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    s = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (lastComma >= 0) {
    const parts = s.split(",");
    s = parts.length === 2 ? `${parts[0]}.${parts[1]}` : parts.join("");
  } else if (lastDot >= 0) {
    const parts = s.split(".");
    if (parts.length > 2) s = parts.join("");
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const [int, frac = ""] = s.split(".");
  if (frac.length > maxDecimals) return null;
  const out = `${BigInt(int)}${frac.replace(/0+$/, "") ? `.${frac.replace(/0+$/, "")}` : ""}`;
  return /^0(\.0*)?$/.test(out) ? null : out;
}

export interface AliasOption {
  id: string;
  label: string;
  normalizedLabel: string;
  materialId: string;
  unitsPerItem: string;
  lastItemPrice: string | null;
  useCount: number;
}

/** The alias this wording refers to, if this supplier used it before. */
export function matchAlias<T extends Pick<AliasOption, "normalizedLabel">>(
  label: string,
  aliases: T[],
): T | undefined {
  const key = normalizeAliasLabel(label);
  if (!key) return undefined;
  return aliases.find((a) => a.normalizedLabel === key);
}
