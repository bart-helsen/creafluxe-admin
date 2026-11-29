import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { formatDate, formatEUR } from "@/lib/money";
import { updateSupplierAction } from "@/lib/inventory-actions";
import { PURCHASE_STATUS_LABELS } from "@/lib/purchases";
import SupplierPurchaseFields from "@/components/SupplierPurchaseFields";
import ActionForm, { SubmitButton } from "@/components/ActionForm";
import { deleteSupplierItemAliasAction } from "@/lib/purchase-actions";

export default async function SupplierDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const supplier = await prisma.supplier.findUnique({
    where: { id },
    include: {
      supplierMaterials: {
        include: { material: true },
        orderBy: { material: { name: "asc" } },
      },
      purchaseInvoices: {
        orderBy: [{ invoiceDate: { sort: "desc", nulls: "first" } }, { receivedAt: "desc" }],
        take: 20,
      },
      itemAliases: {
        include: { material: { select: { id: true, name: true, unit: true } } },
        orderBy: { label: "asc" },
      },
    },
  });
  if (!supplier) notFound();

  return (
    <div className="page">
      <header className="page-header">
        <Link href="/suppliers" className="muted small">
          ← Leveranciers
        </Link>
        <h1>{supplier.name}</h1>
        <p className="muted">
          <span className="status-pill">
            {supplier.active ? "Actief" : "Inactief"}
          </span>
        </p>
      </header>

      <div className="detail-grid">
        <div className="detail-main">
          <section className="panel">
            <h2>Geleverde materialen ({supplier.supplierMaterials.length})</h2>
            {supplier.supplierMaterials.length === 0 ? (
              <p className="muted small">
                Nog geen materialen. Koppel prijzen op de materiaalpagina.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Materiaal</th>
                      <th>Leverancier-SKU</th>
                      <th>Prijs</th>
                      <th>Voorkeur</th>
                    </tr>
                  </thead>
                  <tbody>
                    {supplier.supplierMaterials.map((sm) => (
                      <tr key={sm.id}>
                        <td>
                          <Link
                            href={`/materials/${sm.materialId}`}
                            className="link-strong"
                          >
                            {sm.material.name}
                          </Link>
                        </td>
                        <td className="muted small">
                          {sm.supplierSku ?? "—"}
                        </td>
                        <td>
                          {formatEUR(sm.unitPrice.toString())}/
                          {sm.material.unit}
                        </td>
                        <td>
                          {sm.isPreferred ? (
                            <span className="status-pill">Voorkeur</span>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel">
            <h2>Benamingen op facturen ({supplier.itemAliases.length})</h2>
            <p className="muted small">
              Hoe deze leverancier artikels noemt, en met welk materiaal en welke omrekening ze
              ingeboekt worden. Geleerd bij het inboeken van voorraad op een inkoopfactuur; boek je
              dezelfde benaming opnieuw met een ander materiaal of een andere omrekening, dan wordt
              die bijgewerkt.
            </p>
            {supplier.itemAliases.length > 0 && (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Op de factuur</th>
                      <th>Materiaal</th>
                      <th>Omrekening</th>
                      <th>Laatste prijs</th>
                      <th>Gebruikt</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {supplier.itemAliases.map((a) => (
                      <tr key={a.id}>
                        <td>{a.label}</td>
                        <td>
                          <Link href={`/materials/${a.materialId}`} className="link-strong">
                            {a.material.name}
                          </Link>
                        </td>
                        <td className="nowrap">
                          1 stuk = {a.unitsPerItem.toString().replace(".", ",")} {a.material.unit}
                        </td>
                        <td className="nowrap">
                          {a.lastItemPrice ? formatEUR(a.lastItemPrice.toString()) : "—"}
                        </td>
                        <td className="muted small nowrap">
                          {a.useCount}× · {formatDate(a.lastUsedAt)}
                        </td>
                        <td>
                          <ActionForm
                            action={deleteSupplierItemAliasAction}
                            className="inline-actions"
                            confirm={`‘${a.label}’ vergeten? Geboekte voorraad blijft staan.`}
                          >
                            <input type="hidden" name="aliasId" value={a.id} />
                            <input type="hidden" name="supplierId" value={supplier.id} />
                            <SubmitButton className="btn-link-danger" pendingLabel="…">
                              Vergeten
                            </SubmitButton>
                          </ActionForm>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel">
            <h2>Inkoopfacturen</h2>
            {supplier.purchaseInvoices.length === 0 ? (
              <p className="muted small">Nog geen inkoopfacturen van deze leverancier.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Nummer</th>
                      <th>Datum</th>
                      <th>Bruto</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {supplier.purchaseInvoices.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <Link href={`/purchases/${p.id}`} className="link-strong">
                            {p.invoiceNumber ?? p.fileName ?? "—"}
                          </Link>
                        </td>
                        <td className="nowrap">{formatDate(p.invoiceDate)}</td>
                        <td className="nowrap">
                          {p.grossAmount == null
                            ? "—"
                            : p.currency === "EUR"
                              ? formatEUR(p.grossAmount.toString())
                              : `${p.currency} ${p.grossAmount.toString().replace(".", ",")}`}
                        </td>
                        <td>
                          <span className={`status-pill status-pill--purchase-${p.status.toLowerCase()}`}>
                            {PURCHASE_STATUS_LABELS[p.status]}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <div className="detail-side">
          <section className="panel">
            <h2>Gegevens</h2>
            <form action={updateSupplierAction} className="stack-form">
              <input type="hidden" name="id" value={supplier.id} />
              <label className="field">
                Naam *
                <input name="name" defaultValue={supplier.name} required />
              </label>
              <label className="field">
                E-mail
                <input name="email" defaultValue={supplier.email ?? ""} />
              </label>
              <label className="field">
                Telefoon
                <input name="phone" defaultValue={supplier.phone ?? ""} />
              </label>
              <label className="field">
                Website
                <input name="website" defaultValue={supplier.website ?? ""} />
              </label>
              <label className="field">
                Jouw klantnummer
                <input
                  name="customerNumber"
                  defaultValue={supplier.customerNumber ?? ""}
                />
              </label>
              <label className="field">
                Straat
                <input
                  name="addressStreet"
                  defaultValue={supplier.addressStreet ?? ""}
                />
              </label>
              <label className="field">
                Postcode
                <input
                  name="addressPostal"
                  defaultValue={supplier.addressPostal ?? ""}
                />
              </label>
              <label className="field">
                Gemeente
                <input
                  name="addressCity"
                  defaultValue={supplier.addressCity ?? ""}
                />
              </label>
              <label className="field">
                Land
                <input
                  name="addressCountry"
                  defaultValue={supplier.addressCountry ?? ""}
                />
              </label>
              <SupplierPurchaseFields supplier={supplier} />
              <label className="field">
                Notities
                <input name="notes" defaultValue={supplier.notes ?? ""} />
              </label>
              <label className="check-field">
                <input
                  type="checkbox"
                  name="active"
                  defaultChecked={supplier.active}
                />
                Actief
              </label>
              <button type="submit" className="btn-primary">
                Opslaan
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
