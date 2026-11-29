"use client";

import { useState } from "react";
import type { StockMovementType } from "@prisma/client";
import { recordMovementAction } from "@/lib/inventory-actions";
import { formatSheetSize, isAreaUnit, parseSheetSizes } from "@/lib/sheet-size";
import { parseQuantity } from "@/lib/stock-aliases";

const MOVEMENT_LABELS: Record<StockMovementType, string> = {
  PURCHASE: "Aankoop",
  CONSUMPTION: "Verbruik",
  ADJUSTMENT: "Correctie",
  RETURN: "Retour",
  WASTE: "Afval",
};

// The stock-movement ("book a purchase / consumption / correction") form.
// A client component so a purchase can reuse what the material already knows:
// it defaults to the preferred supplier and its price, and picking another
// supplier auto-fills that supplier's saved price — no re-typing.
export default function MovementForm({
  materialId,
  unit,
  suppliers,
  priceBySupplier,
  defaultSupplierId,
  defaultUnitCost,
}: {
  materialId: string;
  unit: string;
  suppliers: { id: string; name: string }[];
  priceBySupplier: Record<string, string>;
  defaultSupplierId: string;
  defaultUnitCost: string;
}) {
  const [type, setType] = useState<StockMovementType>("PURCHASE");
  const [supplierId, setSupplierId] = useState(defaultSupplierId);
  const [unitCost, setUnitCost] = useState(
    priceBySupplier[defaultSupplierId] ?? defaultUnitCost,
  );

  // Sheet calculator (materials in m²): "2 platen van 600x400" → 0,48 m².
  const [quantity, setQuantity] = useState("");
  const [sheets, setSheets] = useState("1");
  const [sheetSize, setSheetSize] = useState("");
  const [sheetPrice, setSheetPrice] = useState("");
  const isArea = isAreaUnit(unit);
  const size = isArea ? parseSheetSizes(sheetSize)[0] : undefined;
  const sheetCount = parseQuantity(sheets, 3);
  const pricePerSheet = sheetPrice ? parseQuantity(sheetPrice.replace(/^€\s*/, ""), 4) : null;
  const sheetArea = size && sheetCount ? Number(sheetCount) * Number(size.areaM2) : null;
  const pricePerM2 = size && pricePerSheet ? Number(pricePerSheet) / Number(size.areaM2) : null;
  const nl = (n: number, d: number) => n.toLocaleString("nl-BE", { maximumFractionDigits: d, useGrouping: false });

  // The movement action reads plain dot decimals ("0.48"), so fill those in.
  const dot = (n: number, d: number) => String(Number(n.toFixed(d)));
  function fillFromSheets() {
    if (sheetArea == null) return;
    setQuantity(dot(sheetArea, 3));
    if (pricePerM2 != null && type === "PURCHASE") setUnitCost(dot(pricePerM2, 4));
  }

  function onSupplierChange(id: string) {
    setSupplierId(id);
    // Auto-fill the saved price for that supplier, if we have one.
    if (priceBySupplier[id]) setUnitCost(priceBySupplier[id]);
  }

  const isPurchase = type === "PURCHASE";

  return (
    <form
      action={async (formData) => {
        await recordMovementAction(formData);
        // Booked: clear the amount so a second click can't book it twice.
        setQuantity("");
        setSheetSize("");
        setSheets("1");
        setSheetPrice("");
      }}
      className="form-grid"
    >
      <input type="hidden" name="materialId" value={materialId} />
      <label className="field">
        Type
        <select
          name="type"
          value={type}
          onChange={(e) => setType(e.target.value as StockMovementType)}
        >
          {(Object.keys(MOVEMENT_LABELS) as StockMovementType[]).map((t) => (
            <option key={t} value={t}>
              {MOVEMENT_LABELS[t]}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Aantal ({unit})
        <input
          name="quantity"
          inputMode="decimal"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          required
        />
      </label>
      {isArea && (
        <fieldset className="sheet-calc form-col-2">
          <legend className="small">Platen omrekenen naar {unit}</legend>
          <div className="stock-line">
            <label className="field">
              Aantal platen
              <input inputMode="decimal" value={sheets} onChange={(e) => setSheets(e.target.value)} />
            </label>
            <label className="field">
              Formaat
              <input
                value={sheetSize}
                onChange={(e) => setSheetSize(e.target.value)}
                placeholder="bv. 600 x 400 mm"
                autoComplete="off"
              />
            </label>
            <label className="field">
              Prijs per plaat (bij aankoop)
              <input
                inputMode="decimal"
                value={sheetPrice}
                onChange={(e) => setSheetPrice(e.target.value)}
                placeholder="excl. btw"
                disabled={!isPurchase}
              />
            </label>
          </div>
          <div className="inline-actions">
            <span className="muted small">
              {size && sheetArea != null
                ? `${formatSheetSize(size)}${size.unitGuessed ? " (eenheid aangenomen)" : ""} → ${nl(sheetArea, 3)} ${unit}${
                    pricePerM2 != null && isPurchase ? ` · € ${nl(pricePerM2, 4)}/${unit}` : ""
                  }`
                : sheetSize.trim()
                  ? "Geen formaat herkend — schrijf bv. 600 x 400 mm."
                  : "Vul het formaat in om het aantal te berekenen."}
            </span>
            <button
              type="button"
              className="btn-ghost btn-ghost--dark"
              onClick={fillFromSheets}
              disabled={sheetArea == null}
            >
              Invullen
            </button>
          </div>
        </fieldset>
      )}
      <label className="field">
        Leverancier (bij aankoop)
        <select
          name="supplierId"
          value={supplierId}
          onChange={(e) => onSupplierChange(e.target.value)}
          disabled={!isPurchase}
        >
          <option value="">—</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Aankoopprijs (bij aankoop)
        <input
          name="unitCost"
          inputMode="decimal"
          placeholder="excl. btw"
          value={unitCost}
          onChange={(e) => setUnitCost(e.target.value)}
          disabled={!isPurchase}
        />
      </label>
      <label className="field form-col-2">
        Reden / notitie
        <input name="reason" placeholder="Optioneel" />
      </label>
      <div className="form-actions form-col-2">
        <button type="submit" className="btn-primary">
          Beweging boeken
        </button>
        <span className="muted small">
          Correctie mag negatief zijn (bv. −2 om af te boeken).
        </span>
      </div>
    </form>
  );
}
