import type { PurchaseInvoiceStatus, PurchaseStockStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { sendEmail, NOTIFY_EMAIL } from "@/lib/email";
import { formatDate, formatEUR } from "@/lib/money";
import { PURCHASE_STATUS_LABELS, purchaseTitle } from "@/lib/purchases";

// Nudge e-mail: purchase invoices stuck in "Te controleren" or "Klaar voor
// Dexxter" for more than STALE_DAYS, and materials invoices whose stock hasn't
// been booked for more than STALE_DAYS. Triggered by a scheduler calling
// /api/cron/purchase-reminders (see README). Safe to run as often as you like:
// each invoice is mentioned at most once every REMIND_EVERY_DAYS (separately
// for the Dexxter and the stock track), so a daily cron gives a nudge every few
// days, not a daily pile of mail.

export const STALE_DAYS = 7;
export const REMIND_EVERY_DAYS = 3;
// Scheduler runs never start at exactly the same second, so "3 days" between a
// Thursday and a Sunday run can come out a little short. Allow some slack so a
// slightly early run still counts as due.
const SLACK_HOURS = 6;

const DAY = 86_400_000;
const APP_URL = process.env.APP_URL ?? "https://admin.creafluxe.be";

export interface ReminderCandidate {
  id: string;
  status: PurchaseInvoiceStatus;
  statusChangedAt: Date;
  lastRemindedAt: Date | null;
}

export interface StockReminderCandidate {
  id: string;
  stockStatus: PurchaseStockStatus;
  stockStatusChangedAt: Date;
  stockRemindedAt: Date | null;
}

function isStale(since: Date, now: Date): boolean {
  return now.getTime() - since.getTime() > STALE_DAYS * DAY;
}

function reminderDue(lastRemindedAt: Date | null, now: Date): boolean {
  return (
    !lastRemindedAt ||
    now.getTime() - lastRemindedAt.getTime() >= REMIND_EVERY_DAYS * DAY - SLACK_HOURS * 3_600_000
  );
}

/**
 * Which invoices are stale, and whether a reminder is due now. A reminder is
 * due when at least one stale invoice hasn't been mentioned for
 * REMIND_EVERY_DAYS; the e-mail then lists ALL stale invoices.
 */
export function pickReminders<T extends ReminderCandidate>(
  invoices: T[],
  now: Date,
): { stale: T[]; due: boolean } {
  const stale = invoices.filter(
    (i) => (i.status === "RECEIVED" || i.status === "CHECKED") && isStale(i.statusChangedAt, now),
  );
  return { stale, due: stale.some((i) => reminderDue(i.lastRemindedAt, now)) };
}

/** The same for the stock track: materials invoices waiting to be booked into stock. */
export function pickStockReminders<T extends StockReminderCandidate>(
  invoices: T[],
  now: Date,
): { stale: T[]; due: boolean } {
  const stale = invoices.filter(
    (i) => i.stockStatus === "PENDING" && isStale(i.stockStatusChangedAt, now),
  );
  return { stale, due: stale.some((i) => reminderDue(i.stockRemindedAt, now)) };
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const TD = "padding:6px 8px;border-bottom:1px solid #eee";
const TH = "padding:6px 8px";

interface MailRow {
  id: string;
  supplierName: string | null;
  invoiceNumber: string | null;
  fileName: string | null;
  invoiceDate: Date | null;
  grossAmount: { toString(): string } | null;
  currency: string;
}

function amountCell(i: MailRow): string {
  if (i.grossAmount == null) return "—";
  return i.currency === "EUR" ? formatEUR(i.grossAmount.toString()) : `${i.currency} ${i.grossAmount.toString()}`;
}

function titleCell(i: MailRow): string {
  return `<a href="${APP_URL}/purchases/${i.id}" style="color:#16223a"><strong>${esc(purchaseTitle(i))}</strong></a>`;
}

/** Send the nudge when one is due. Returns how many stale invoices it listed (0 = no mail). */
export async function notifyStalePurchases(now: Date = new Date()): Promise<number> {
  const select = {
    id: true,
    status: true,
    statusChangedAt: true,
    lastRemindedAt: true,
    stockStatus: true,
    stockStatusChangedAt: true,
    stockRemindedAt: true,
    supplierName: true,
    invoiceNumber: true,
    fileName: true,
    invoiceDate: true,
    grossAmount: true,
    currency: true,
  } as const;
  const [open, stockOpen] = await Promise.all([
    prisma.purchaseInvoice.findMany({
      where: { status: { in: ["RECEIVED", "CHECKED"] } },
      select,
      orderBy: { statusChangedAt: "asc" },
    }),
    prisma.purchaseInvoice.findMany({
      where: { stockStatus: "PENDING" },
      select,
      orderBy: { stockStatusChangedAt: "asc" },
    }),
  ]);
  const dexxter = pickReminders(open, now);
  const stock = pickStockReminders(stockOpen, now);
  if (!dexxter.due && !stock.due) return 0;
  const stale = dexxter.stale;
  const stockStale = stock.stale;

  const received = stale.filter((i) => i.status === "RECEIVED").length;
  const checked = stale.length - received;

  const rows = stale
    .map((i) => {
      const days = Math.floor((now.getTime() - i.statusChangedAt.getTime()) / DAY);
      return `<tr>
        <td style="${TD}">${titleCell(i)}</td>
        <td style="${TD}">${formatDate(i.invoiceDate)}</td>
        <td style="${TD};text-align:right">${amountCell(i)}</td>
        <td style="${TD}">${PURCHASE_STATUS_LABELS[i.status]}</td>
        <td style="${TD};text-align:right">${days} d</td>
      </tr>`;
    })
    .join("");

  const stockRows = stockStale
    .map((i) => {
      const days = Math.floor((now.getTime() - i.stockStatusChangedAt.getTime()) / DAY);
      return `<tr>
        <td style="${TD}">${titleCell(i)}</td>
        <td style="${TD}">${formatDate(i.invoiceDate)}</td>
        <td style="${TD};text-align:right">${amountCell(i)}</td>
        <td style="${TD};text-align:right">${days} d</td>
      </tr>`;
    })
    .join("");

  const parts = [
    received ? `${received} te controleren` : null,
    checked ? `${checked} klaar voor Dexxter` : null,
    stockStale.length ? `${stockStale.length} voorraad in te boeken` : null,
  ].filter(Boolean);
  const subject = `Inkoopfacturen wachten: ${parts.join(", ")}`;

  const dexxterSection = stale.length
    ? `
    <p style="margin:4px 0">
      Deze facturen staan al meer dan ${STALE_DAYS} dagen in dezelfde stap.
      ${checked ? "Download het Dexxter-pakket en upload ze in één keer." : ""}
    </p>
    <table style="border-collapse:collapse;width:100%;margin:12px 0;font-size:14px">
      <thead>
        <tr style="background:#16223a;color:#fff">
          <th style="${TH};text-align:left">Factuur</th>
          <th style="${TH};text-align:left">Datum</th>
          <th style="${TH};text-align:right">Bedrag</th>
          <th style="${TH};text-align:left">Stap</th>
          <th style="${TH};text-align:right">Wacht</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`
    : "";

  const stockSection = stockStale.length
    ? `
    <h3 style="color:#16223a;margin:18px 0 4px">Voorraad in te boeken</h3>
    <p style="margin:4px 0">
      Het materiaal van deze facturen staat nog niet in de voorraad. Boek het in, of kies
      ‘Geen voorraad’ als er niets op voorraad gaat.
    </p>
    <table style="border-collapse:collapse;width:100%;margin:12px 0;font-size:14px">
      <thead>
        <tr style="background:#16223a;color:#fff">
          <th style="${TH};text-align:left">Factuur</th>
          <th style="${TH};text-align:left">Datum</th>
          <th style="${TH};text-align:right">Bedrag</th>
          <th style="${TH};text-align:right">Wacht</th>
        </tr>
      </thead>
      <tbody>${stockRows}</tbody>
    </table>`
    : "";

  const html = `
  <div style="font-family:system-ui,Segoe UI,Arial,sans-serif;color:#1b1f24;max-width:680px">
    <h2 style="color:#16223a">Inkoopfacturen wachten op je</h2>
    ${dexxterSection}
    ${stockSection}
    <p>
      <a href="${APP_URL}/purchases${stale.length ? "" : "?bucket=STOCK"}" style="display:inline-block;background:#16223a;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">
        Inkoopfacturen openen
      </a>
    </p>
  </div>`;

  const result = await sendEmail({ to: NOTIFY_EMAIL, subject, html });

  await prisma.$transaction([
    prisma.notificationLog.create({
      data: {
        type: "PURCHASE_INVOICE_REMINDER",
        channel: "email",
        subject,
        status: result.ok ? "SENT" : "FAILED",
        error: result.ok ? null : (result as { error: string }).error,
      },
    }),
    ...(result.ok
      ? [
          prisma.purchaseInvoice.updateMany({
            where: { id: { in: stale.map((i) => i.id) } },
            data: { lastRemindedAt: now },
          }),
          prisma.purchaseInvoice.updateMany({
            where: { id: { in: stockStale.map((i) => i.id) } },
            data: { stockRemindedAt: now },
          }),
        ]
      : []),
  ]);

  return stale.length + stockStale.length;
}
