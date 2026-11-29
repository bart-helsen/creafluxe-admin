import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db", () => ({ prisma: {} }));
vi.mock("@/lib/email", () => ({ sendEmail: vi.fn(), NOTIFY_EMAIL: "x@example.be" }));
vi.mock("@/server/materials/stock", () => ({ recordStockMovement: vi.fn() }));
vi.mock("@/server/purchases/extract", () => ({ extractFromFile: vi.fn(), extractionJson: vi.fn() }));

import { canTransition, nextStockStatus, purchaseConfirmMissing } from "./purchaseInvoices";
import { pickReminders, pickStockReminders } from "./notifyStale";

describe("nextStockStatus", () => {
  const base = { current: "NOT_NEEDED", status: "CHECKED", category: "MATERIALS", hasMovements: false } as const;

  it("a confirmed materials invoice waits for stock", () => {
    expect(nextStockStatus(base)).toBe("PENDING");
    expect(nextStockStatus({ ...base, status: "UPLOADED_TO_DEXXTER" })).toBe("PENDING");
  });

  it("unconfirmed invoices and other categories never wait", () => {
    expect(nextStockStatus({ ...base, status: "RECEIVED" })).toBe("NOT_NEEDED");
    expect(nextStockStatus({ ...base, category: "SOFTWARE" })).toBe("NOT_NEEDED");
    expect(nextStockStatus({ ...base, current: "PENDING", category: "SHIPPING" })).toBe("NOT_NEEDED");
    expect(nextStockStatus({ ...base, current: "PENDING", status: "RECEIVED" })).toBe("NOT_NEEDED");
  });

  it("booked stock always counts, whatever the category", () => {
    expect(nextStockStatus({ ...base, hasMovements: true })).toBe("BOOKED");
    expect(nextStockStatus({ ...base, category: "OTHER", hasMovements: true })).toBe("BOOKED");
    expect(nextStockStatus({ ...base, status: "RECEIVED", hasMovements: true })).toBe("BOOKED");
  });

  it("keeps ‘Geen voorraad’ when the invoice is saved again", () => {
    expect(nextStockStatus({ ...base, current: "SKIPPED" })).toBe("SKIPPED");
  });
});

describe("pickStockReminders", () => {
  const now = new Date("2026-11-29T08:00:00Z");
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

  it("only lists invoices waiting for stock for more than 7 days", () => {
    const { stale, due } = pickStockReminders(
      [
        { id: "a", stockStatus: "PENDING", stockStatusChangedAt: daysAgo(8), stockRemindedAt: null },
        { id: "b", stockStatus: "PENDING", stockStatusChangedAt: daysAgo(2), stockRemindedAt: null },
        { id: "c", stockStatus: "SKIPPED", stockStatusChangedAt: daysAgo(30), stockRemindedAt: null },
        { id: "d", stockStatus: "BOOKED", stockStatusChangedAt: daysAgo(30), stockRemindedAt: null },
      ],
      now,
    );
    expect(stale.map((i) => i.id)).toEqual(["a"]);
    expect(due).toBe(true);
  });

  it("does not nag again within the reminder interval", () => {
    const r = pickStockReminders(
      [{ id: "a", stockStatus: "PENDING", stockStatusChangedAt: daysAgo(10), stockRemindedAt: daysAgo(1) }],
      now,
    );
    expect(r).toMatchObject({ due: false });
  });
});

describe("canTransition", () => {
  it("allows the forward flow and stepping back one step", () => {
    expect(canTransition("RECEIVED", "CHECKED")).toBe(true);
    expect(canTransition("CHECKED", "UPLOADED_TO_DEXXTER")).toBe(true);
    expect(canTransition("CHECKED", "RECEIVED")).toBe(true);
    expect(canTransition("UPLOADED_TO_DEXXTER", "CHECKED")).toBe(true);
  });

  it("never skips the review step", () => {
    expect(canTransition("RECEIVED", "UPLOADED_TO_DEXXTER")).toBe(false);
    expect(canTransition("UPLOADED_TO_DEXXTER", "RECEIVED")).toBe(false);
  });
});

describe("purchaseConfirmMissing", () => {
  it("lists what's still needed to confirm", () => {
    expect(purchaseConfirmMissing({ supplierName: "Acme", grossAmount: "10.00" })).toEqual([
      "factuurnummer",
      "factuurdatum",
      "nettobedrag",
    ]);
    expect(
      purchaseConfirmMissing({
        supplierName: "Acme",
        invoiceNumber: "1",
        invoiceDate: "2026-01-01",
        netAmount: "10.00",
        grossAmount: "10.00",
      }),
    ).toEqual([]);
  });
});

describe("pickReminders", () => {
  const now = new Date("2026-10-24T08:00:00Z");
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

  it("only counts invoices stuck for more than 7 days", () => {
    const { stale, due } = pickReminders(
      [
        { id: "a", status: "RECEIVED", statusChangedAt: daysAgo(8), lastRemindedAt: null },
        { id: "b", status: "CHECKED", statusChangedAt: daysAgo(6), lastRemindedAt: null },
        { id: "c", status: "UPLOADED_TO_DEXXTER", statusChangedAt: daysAgo(30), lastRemindedAt: null },
      ],
      now,
    );
    expect(stale.map((i) => i.id)).toEqual(["a"]);
    expect(due).toBe(true);
  });

  it("does not nag again within the reminder interval", () => {
    const recent = pickReminders(
      [{ id: "a", status: "CHECKED", statusChangedAt: daysAgo(10), lastRemindedAt: daysAgo(1) }],
      now,
    );
    expect(recent).toMatchObject({ due: false });
    const later = pickReminders(
      [{ id: "a", status: "CHECKED", statusChangedAt: daysAgo(10), lastRemindedAt: daysAgo(3) }],
      now,
    );
    expect(later.due).toBe(true);
  });

  it("still reminds on a Thursday → Sunday schedule when the run starts a bit early", () => {
    const thursday = new Date("2026-10-22T07:00:30Z");
    const sunday = new Date("2026-10-25T07:00:05Z"); // 25 s short of 3 days
    const r = pickReminders(
      [{ id: "a", status: "CHECKED", statusChangedAt: daysAgo(10), lastRemindedAt: thursday }],
      sunday,
    );
    expect(r.due).toBe(true);
  });
});
