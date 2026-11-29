"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import type { ActionState } from "@/components/ActionForm";
import { SubmitButton } from "@/components/ActionForm";
import { bookPurchaseStockAction } from "@/lib/purchase-actions";
import { formatSheetSize, isAreaUnit, parseSheetSizes } from "@/lib/sheet-size";
import { matchAlias, parseQuantity, type AliasOption } from "@/lib/stock-aliases";

// Book one invoice line into stock. Type (or pick) the item as the supplier
// wrote it: wording this supplier used before fills in the material, the
// conversion to the material's unit and the last price. Whatever you book with
// a name is remembered for next time (on the server), so repeat orders become
// "pick, type the quantity, book".
//
// For materials tracked in m², a sheet size in the article name (stock sheets)
// or in the "Afmeting" field (custom cuts, pasted from the description) sets the
// m² per sheet. A size typed in "Afmeting" wins over the remembered conversion,
// because a custom cut differs from order to order.

export interface StockMaterialOption {
  id: string;
  name: string;
  sku: string;
  unit: string;
}

/** Where the conversion currently comes from; a manual edit is never overwritten. */
type FactorSource = "default" | "alias" | "size" | "manual";

const fmt = (n: number, digits = 3) =>
  n.toLocaleString("nl-BE", { maximumFractionDigits: digits });
const comma = (s: string) => s.replace(".", ",");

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
  const [sizeText, setSizeText] = useState("");
  const [materialId, setMaterialId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [factor, setFactor] = useState("1");
  const [factorSource, setFactorSource] = useState<FactorSource>("default");
  const [sizeIndex, setSizeIndex] = useState(0);
  const [price, setPrice] = useState("");
  const [matchedId, setMatchedId] = useState<string | null>(null);

  // A fresh, empty form after each successful booking (the next invoice line).
  useEffect(() => {
    if (!state?.success) return;
    setLabel("");
    setSizeText("");
    setMaterialId("");
    setQuantity("");
    setFactor("1");
    setFactorSource("default");
    setSizeIndex(0);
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

  // Sheet sizes: from "Afmeting" when filled in, else from the article name.
  const isArea = isAreaUnit(material?.unit);
  const sizeFromField = sizeText.trim() !== "";
  const sizes = useMemo(
    () => (isArea ? parseSheetSizes(sizeFromField ? sizeText : label) : []),
    [isArea, sizeFromField, sizeText, label],
  );
  const chosen = sizes.length ? sizes[Math.min(sizeIndex, sizes.length - 1)] : undefined;

  // Apply the size as m² per sheet, unless you typed a conversion yourself or a
  // remembered one applies (a size in "Afmeting" still beats a remembered one).
  useEffect(() => {
    if (!chosen || factorSource === "manual") return;
    if (factorSource === "alias" && !sizeFromField) return;
    setFactor(comma(chosen.areaM2));
    setFactorSource("size");
  }, [chosen, factorSource, sizeFromField]);

  function apply(alias: AliasOption, alsoLabel: boolean) {
    if (alsoLabel) setLabel(alias.label);
    setMaterialId(alias.materialId);
    setFactor(comma(alias.unitsPerItem));
    setFactorSource("alias");
    setSizeIndex(0);
    if (alias.lastItemPrice) setPrice(comma(alias.lastItemPrice));
    setMatchedId(alias.id);
  }

  function onLabel(value: string) {
    setLabel(value);
    setSizeIndex(0);
    const hit = matchAlias(value, aliases);
    if (hit && materialById.has(hit.materialId)) apply(hit, false);
    else {
      setMatchedId(null);
      if (factorSource === "alias") setFactorSource("default");
    }
  }

  function onMaterial(id: string) {
    setMaterialId(id);
    setMatchedId(null);
    // A conversion that came from a remembered name or a sheet size belongs to
    // the previous material; start again from 1 (a size re-applies if it fits).
    if (factorSource === "alias" || factorSource === "size") {
      setFactor("1");
      setFactorSource("default");
    }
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
  // An m² material booked at "1 per item" without a recognised size is almost
  // always a sheet counted as 1 m² by mistake.
  const missingSize = isArea && !chosen && factorSource !== "manual" && factorSource !== "alias" && f === "1";
  const listId = `stock-aliases-${invoiceId}`;

  return (
    <form action={formAction} className="stack-form">
      <input type="hidden" name="id" value={invoiceId} />
      <input
        type="hidden"
        name="sizeNote"
        value={chosen && factorSource === "size" ? formatSheetSize(chosen) : ""}
      />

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

      <select name="materialId" value={materialId} onChange={(e) => onMaterial(e.target.value)} required>
        <option value="" disabled>
          Kies materiaal…
        </option>
        {materials.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name} ({m.sku})
          </option>
        ))}
      </select>

      {isArea && (
        <label className="field">
          Afmeting per stuk (bij maatwerk)
          <input
            value={sizeText}
            onChange={(e) => {
              setSizeText(e.target.value);
              setSizeIndex(0);
            }}
            placeholder="bv. 600 x 400 mm — plak gerust de omschrijving"
            autoComplete="off"
          />
        </label>
      )}
      {isArea && sizes.length > 1 && (
        <div className="stock-picks">
          <span className="muted small">Formaten gevonden:</span>
          {sizes.map((s, i) => (
            <button
              key={`${s.widthMm}x${s.heightMm}`}
              type="button"
              className={`stock-pick ${s === chosen ? "stock-pick--active" : ""}`}
              onClick={() => {
                setSizeIndex(i);
                if (factorSource === "manual" || factorSource === "alias") setFactorSource("default");
              }}
            >
              {formatSheetSize(s)}
            </button>
          ))}
        </div>
      )}
      {isArea && chosen && (
        <p className="small stock-hint">
          Formaat {formatSheetSize(chosen)}
          {chosen.unitGuessed ? " (eenheid aangenomen)" : ""} = {comma(chosen.areaM2)} m² per stuk
          {factorSource !== "size" && (
            <>
              {" "}
              <button
                type="button"
                className="btn-link"
                onClick={() => {
                  setFactor(comma(chosen.areaM2));
                  setFactorSource("size");
                }}
              >
                Gebruiken
              </button>
            </>
          )}
        </p>
      )}
      {missingSize && (
        <p className="small stock-warn">
          Geen formaat gevonden. Vul de afmeting in, of het aantal m² per stuk — anders telt één
          plaat als 1 m².
        </p>
      )}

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
            onChange={(e) => {
              setFactor(e.target.value);
              setFactorSource("manual");
            }}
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
