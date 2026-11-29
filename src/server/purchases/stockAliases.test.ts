import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db", () => ({ prisma: {} }));

import { bookingAmounts } from "./stockAliases";

describe("bookingAmounts", () => {
  it("converts invoice items into material units and cost per unit", () => {
    // 2 sheets of 1220x2440 at € 24,50 each, stock kept in m².
    expect(bookingAmounts({ invoiceQuantity: "2", unitsPerItem: "2.9768", itemPrice: "24.50" })).toEqual({
      quantity: "5.954",
      unitCost: "8.2303",
    });
  });

  it("is a plain booking with a conversion of 1", () => {
    expect(bookingAmounts({ invoiceQuantity: "10", unitsPerItem: "1", itemPrice: "3.2" })).toEqual({
      quantity: "10",
      unitCost: "3.2",
    });
  });

  it("handles packs and a missing price", () => {
    // 3 boxes of 50 keychains, no price typed.
    expect(bookingAmounts({ invoiceQuantity: "3", unitsPerItem: "50", itemPrice: null })).toEqual({
      quantity: "150",
      unitCost: null,
    });
  });
});
