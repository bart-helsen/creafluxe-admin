"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import type { ActionState } from "@/components/ActionForm";
import { SubmitButton } from "@/components/ActionForm";
import { bookPurchaseStockAction } from "@/lib/purchase-actions";
import { matchAlias, parseQuantity, type AliasOption } from "@/lib/stock-aliases";

// Book one invoice line into stock. Type (or pick) the item as the supplier
// wrote it: wording this supplier used before fills in the material, the
// conversion to the material's unit and the last price. Whatever you book with
// a name is remembered for next time (on the server), so repeat orders become
// "pick, type the quantity, book".

export interface StockMaterialOption {
  id: string;
  name: string;
  sku: string;
  unit: string;
}

const fmt = (n: number, digits = 3) =>
  n.toLocaleString("nl-BE", { maximumFractionDigits: digits });

export default function PurchaseStockForm({
  invoiceId,
  supplierName,
  materials,
  aliases,
}: {
  invoiceId: string;
  /** null when the invoice has no supplier yet — names can't be remembered then. */
  supplierName: string | null;
  materials: StockMaterialOption[];
  aliases: AliasOption[];
}) {
  const [state, formAction] = useActionState<ActionState | undefined, FormData>(
    bookPurchaseStockAction,
    undefined,
  );
  const [label, setLabel] = useState("");
  const [materialId, setMaterialId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [factor, setFactor] = useState("1");
  const [price, setPrice] = useState("");
  const [matchedId, setMatchedId] = useState<string | null>(null);

  // A fresh, empty form after each successful booking (the next invoice line).
  useEffect(() => {
    if (!state?.success) return;
    setLabel("");
    setMaterialId("");
    setQuantity("");
    setFactor("1");
    setPrice("");
    setMatchedId(null);
  }, [state]);

  const materialById = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);
  const material = materialById.get(materialId);
  const matched = aliases.find((a) => a.id === matchedId);
  const quickPicks = useMemo(
    () =>
      [...aliases]
        .filter((a) => materialById.has(a.materialId))
        .sort((a, b) => b.useCount - a.useCount)
        .slice(0, 8),
    [aliases, materialById],
  );

  function apply(alias: AliasOption, alsoLabel: boolean) {
    if (alsoLabel) setLabel(alias.label);
    setMaterialId(alias.materialId);
    setFactor(alias.unitsPerItem.replace(".", ","));
    if (alias.lastItemPrice) setPrice(alias.lastItemPrice.replace(".", ","));
    setMatchedId(alias.id);
  }

  function onLabel(value: string) {
    setLabel(value);
    const hit = matchAlias(value, aliases);
    if (hit && materialById.has(hit.materialId)) apply(hit, false);
    else setMatchedId(null);
  }

  // Live preview of what goes into stock.
  const q = parseQuantity(quantity, 3);
  const f = parseQuantity(factor, 4);
  const p = price ? parseQuantity(price.replace(/^€\s*/, ""), 4) : null;
  const preview =
    material && q && f
      ? `+${fmt(Number(q) * Number(f))} ${material.unit} in voorraad${
          p ? ` · € ${fmt(Number(p) / Number(f), 4)}/${material.unit}` : ""
        }`
      : null;
  const listId = `stock-aliases-${invoiceId}`;

  return (
    <form action={formAction} className="stack-form">
      <input type="hidden" name="id" value={invoiceId} />

      {quickPicks.length > 0 && (
        <div className="stock-picks">
          <span className="muted small">Eerder bij {supplierName ?? "deze leverancier"}:</span>
          {quickPicks.map((a) => (
            <button
              key={a.id}
              type="button"
              className={`stock-pick ${a.id === matchedId ? "stock-pick--active" : ""}`}
              onClick={() => apply(a, true)}
              title={`${materialById.get(a.materialId)?.name} · ${a.useCount}× gebruikt`}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}

      <label className="field">
        Artikel zoals op de factuur
        <input
          name="label"
          list={listId}
          value={label}
          onChange={(e) => onLabel(e.target.value)}
          placeholder="bv. Multiplex berk 3mm 1220x2440"
          autoComplete="off"
        />
      </label>
      <datalist id={listId}>
        {aliases.map((a) => (
          <option key={a.id} value={a.label} />
        ))}
      </datalist>
      {matched ? (
        <p className="small stock-hint">
          Herkend: {materialById.get(matched.materialId)?.name} ({matched.useCount}× eerder geboekt)
        </p>
      ) : label.trim() && supplierName ? (
        <p className="muted small">Nieuw voor {supplierName} — wordt onthouden na het inboeken.</p>
      ) : label.trim() ? (
        <p className="muted small">Kies eerst een leverancier op de factuur om benamingen te onthouden.</p>
      ) : null}

      <select
        name="materialId"
        value={materialId}
        onChange={(e) => {
          setMaterialId(e.target.value);
          setMatchedId(null);
        }}
        required
      >
        <option value="" disabled>
          Kies materiaal…
        </option>
        {materials.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name} ({m.sku})
          </option>
        ))}
      </select>

      <div className="stock-line">
        <label className="field">
          Aantal op factuur
          <input
            name="invoiceQuantity"
            inputMode="decimal"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            required
          />
        </label>
        <label className="field">
          {material ? `${material.unit} per stuk` : "Eenheden per stuk"}
          <input
            name="unitsPerItem"
            inputMode="decimal"
            value={factor}
            onChange={(e) => setFactor(e.target.value)}
            title="Hoeveel van de materiaaleenheid één stuk op de factuur is, bv. 1 plaat = 2,977 m² of 1 doos = 50 stuk"
          />
        </label>
        <label className="field">
          Prijs per stuk excl. btw
          <input
            name="itemPrice"
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </label>
      </div>
      {preview && <p className="small stock-hint">{preview}</p>}

      <SubmitButton className="btn-ghost btn-ghost--dark" pendingLabel="Inboeken…">
        Inboeken
      </SubmitButton>
      {state?.error && (
        <p className="form-error" role="alert">
          {state.error}
        </p>
      )}
      {state?.success && (
        <p className="form-success" role="status">
          {state.success}
        </p>
      )}
    </form>
  );
}
