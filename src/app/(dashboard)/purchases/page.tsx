import Link from "next/link";
import type { PurchaseInvoiceStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { formatDate, formatDateTime, formatEUR } from "@/lib/money";
import { checkPurchaseInvoice, findDuplicates, todayInBrussels } from "@/lib/purchase-checks";
import {
  PURCHASE_BUCKETS,
  PURCHASE_BUCKET_LABELS,
  PURCHASE_STATUS_LABELS,
  PURCHASE_STOCK_STATUS_LABELS,
  VAT_TREATMENT_LABELS,
  countryLabel,
  purchaseTitle,
  type PurchaseBucket,
} from "@/lib/purchases";
import { isoDate } from "@/server/purchases/purchaseInvoices";
import { mailboxConfig } from "@/server/purchases/mailbox";
import ActionForm, { SubmitButton } from "@/components/ActionForm";
import { fetchPurchaseMailboxAction } from "@/lib/purchase-actions";

// Inkoopfacturen: every supplier invoice from capture to Dexxter. The default
// tab is "Nog niet in Dexxter" — what still needs your attention. The extra
// "Voorraad in te boeken" tab is the stock track: confirmed materials invoices
// whose material isn't booked into stock yet, whatever their Dexxter status.

const BUCKETS = Object.keys(PURCHASE_BUCKETS) as PurchaseBucket[];
const STOCK_TAB = "STOCK";
type Tab = PurchaseBucket | typeof STOCK_TAB;

export default async function PurchasesPage({
  searchParams,
}: {
  searchParams: Promise<{ bucket?: string; q?: string; confirmed?: string; stock?: string }>;
}) {
  const { bucket: bucketParam, q, confirmed, stock } = await searchParams;
  const bucket: Tab =
    bucketParam === STOCK_TAB
      ? STOCK_TAB
      : BUCKETS.includes(bucketParam as PurchaseBucket)
        ? (bucketParam as PurchaseBucket)
        : "OPEN";
  const search = (q ?? "").trim();
  const statuses = (b: PurchaseBucket) => PURCHASE_BUCKETS[b] as PurchaseInvoiceStatus[];
  const tabWhere = (t: Tab) =>
    t === STOCK_TAB ? { stockStatus: "PENDING" as const } : { status: { in: statuses(t) } };

  const [counts, stockCount, invoices, numbered] = await Promise.all([
    Promise.all(
      BUCKETS.map(async (b) => [
        b,
        await prisma.purchaseInvoice.count({ where: { status: { in: statuses(b) } } }),
      ]),
    ).then((e) => Object.fromEntries(e) as Record<PurchaseBucket, number>),
    prisma.purchaseInvoice.count({ where: tabWhere(STOCK_TAB) }),
    prisma.purchaseInvoice.findMany({
      where: {
        ...tabWhere(bucket),
        ...(search
          ? {
              OR: [
                { supplierName: { contains: search, mode: "insensitive" } },
                { invoiceNumber: { contains: search, mode: "insensitive" } },
                { fileName: { contains: search, mode: "insensitive" } },
                { notes: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      // Oldest first while it still needs work; newest first for the archive.
      orderBy:
        bucket === "UPLOADED" || bucket === "ALL"
          ? [{ invoiceDate: { sort: "desc", nulls: "first" } }, { receivedAt: "desc" }]
          : bucket === STOCK_TAB
            ? { stockStatusChangedAt: "asc" }
            : { receivedAt: "asc" },
      take: 200,
    }),
    prisma.purchaseInvoice.findMany({
      where: { invoiceNumber: { not: null } },
      select: { id: true, supplierId: true, supplierName: true, invoiceNumber: true },
    }),
  ]);

  const today = todayInBrussels();
  const readyCount = counts.CHECKED;
  const mailbox = mailboxConfig();

  return (
    <div className="page">
      <header className="page-header detail-header">
        <div>
          <h1>Inkoopfacturen</h1>
          <p className="muted">
            Leveranciersfacturen van ontvangst tot Dexxter: upload of mail ze door, controleer de
            gegevens, en upload ze in één pakket naar Dexxter.
          </p>
        </div>
        <div className="header-actions header-actions--row">
          <Link href="/purchases/quarter" className="btn-ghost btn-ghost--dark">
            Kwartaaloverzicht
          </Link>
          <Link href="/purchases/pack" className="btn-ghost btn-ghost--dark">
            Dexxter-pakket{readyCount > 0 ? ` (${readyCount})` : ""}
          </Link>
          <Link href="/purchases/new" className="btn-primary">
            + Factuur toevoegen
          </Link>
        </div>
      </header>

      {confirmed && (
        <p className="form-success" role="status">
          Bevestigd ✓ — niets meer te controleren.{" "}
          {stock && (
            <>
              <Link href={`/purchases/${stock}`} className="link-strong">
                Voorraad van die factuur inboeken →
              </Link>{" "}
            </>
          )}
          {readyCount > 0 && (
            <Link href="/purchases/pack" className="link-strong">
              Naar het Dexxter-pakket →
            </Link>
          )}
        </p>
      )}

      {mailbox && (
        <div className="mailbox-bar">
          <p className="muted">
            Mail facturen door naar <strong>{mailbox.user}</strong>; de mailbox wordt elk kwartier
            gelezen.
          </p>
          <ActionForm action={fetchPurchaseMailboxAction} className="inline-actions">
            <SubmitButton className="btn-ghost btn-ghost--dark" pendingLabel="Mailbox lezen…">
              Mailbox nu ophalen
            </SubmitButton>
          </ActionForm>
        </div>
      )}

      <div className="tabs">
        {BUCKETS.map((b) => (
          <Link
            key={b}
            href={`/purchases?bucket=${b}${search ? `&q=${encodeURIComponent(search)}` : ""}`}
            className={`tab ${b === bucket ? "tab--active" : ""}`}
          >
            {PURCHASE_BUCKET_LABELS[b]}
            <span className="tab-count">{counts[b]}</span>
          </Link>
        ))}
        <Link
          href={`/purchases?bucket=${STOCK_TAB}${search ? `&q=${encodeURIComponent(search)}` : ""}`}
          className={`tab ${bucket === STOCK_TAB ? "tab--active" : ""}`}
        >
          {PURCHASE_STOCK_STATUS_LABELS.PENDING}
          <span className="tab-count">{stockCount}</span>
        </Link>
        <form className="tab-search" action="/purchases">
          <input type="hidden" name="bucket" value={bucket} />
          <input
            type="search"
            name="q"
            placeholder="Zoek op leverancier, nummer of bestand"
            defaultValue={search}
          />
        </form>
      </div>

      {invoices.length === 0 ? (
        <div className="panel">
          <p className="muted">
            {bucket === "OPEN"
              ? "Alles staat in Dexxter. 🎉 Nieuwe factuur? Upload ze meteen via ‘+ Factuur toevoegen’."
              : bucket === STOCK_TAB
                ? "Geen materiaalfacturen die nog op voorraad wachten. 🎉"
                : "Geen inkoopfacturen in deze categorie."}
          </p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Factuur</th>
                <th>Datum</th>
                <th>Bruto</th>
                <th>Btw</th>
                <th>Status</th>
                <th>Ontvangen</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((p) => {
                const flags = checkPurchaseInvoice(
                  {
                    ...p,
                    invoiceDate: isoDate(p.invoiceDate),
                    netAmount: p.netAmount?.toString(),
                    vatAmount: p.vatAmount?.toString(),
                    grossAmount: p.grossAmount?.toString(),
                    amountEur: p.amountEur?.toString(),
                  },
                  { today, duplicates: findDuplicates(p, numbered) },
                );
                return (
                  <tr key={p.id}>
                    <td>
                      <Link href={`/purchases/${p.id}`} className="link-strong">
                        {purchaseTitle(p)}
                      </Link>
                      <div className="muted small">
                        {p.supplierCountry ? countryLabel(p.supplierCountry) : ""}
                        {p.source === "EMAIL" ? " · via e-mail" : ""}
                        {flags.length > 0 && (
                          <span className="flag-badge" title={flags.map((f) => f.message).join("\n")}>
                            ⚠ {flags.length}
                          </span>
                        )}
                        {p.stockStatus === "PENDING" && (
                          <span
                            className="flag-badge"
                            title="Materiaal van deze factuur nog niet in de voorraad ingeboekt"
                          >
                            Voorraad
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="nowrap">{formatDate(p.invoiceDate)}</td>
                    <td className="nowrap">
                      {p.grossAmount == null
                        ? "—"
                        : p.currency === "EUR"
                          ? formatEUR(p.grossAmount.toString())
                          : `${p.currency} ${p.grossAmount.toString().replace(".", ",")}`}
                    </td>
                    <td className="small">
                      {p.status === "RECEIVED" ? (
                        <span className="muted">—</span>
                      ) : (
                        VAT_TREATMENT_LABELS[p.vatTreatment]
                      )}
                    </td>
                    <td>
                      <span className={`status-pill status-pill--purchase-${p.status.toLowerCase()}`}>
                        {PURCHASE_STATUS_LABELS[p.status]}
                      </span>
                    </td>
                    <td className="muted small">{formatDateTime(p.receivedAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
