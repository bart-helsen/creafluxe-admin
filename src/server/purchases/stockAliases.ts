import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { toDecimal } from "@/lib/money";
import { normalizeAliasLabel } from "@/lib/stock-aliases";

// Supplier item aliases (see SupplierItemAlias in the schema): the memory that
// turns "how this supplier wrote it on the invoice" into one of your materials
// plus a conversion to the material's unit.

/**
 * What a booking from an invoice line puts into stock: the invoice quantity
 * times the conversion (rounded to the stock column's 3 decimals) and the cost
 * per material unit (price per invoice item ÷ conversion, 4 decimals).
 */
export function bookingAmounts(params: {
  invoiceQuantity: string;
  unitsPerItem: string;
  itemPrice: string | null;
}): { quantity: string; unitCost: string | null } {
  const factor = toDecimal(params.unitsPerItem);
  const quantity = toDecimal(params.invoiceQuantity)
    .mul(factor)
    .toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);
  const unitCost =
    params.itemPrice == null
      ? null
      : toDecimal(params.itemPrice).div(factor).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP).toString();
  return { quantity: quantity.toString(), unitCost };
}

/** Remember (or update) how this supplier names this item. No-op without a label. */
export async function rememberSupplierItemAlias(params: {
  supplierId: string;
  materialId: string;
  label: string | null;
  unitsPerItem: string;
  itemPrice: string | null;
}): Promise<void> {
  const label = params.label?.trim();
  const normalizedLabel = normalizeAliasLabel(label);
  if (!label || !normalizedLabel) return;
  const data = {
    label,
    materialId: params.materialId,
    unitsPerItem: toDecimal(params.unitsPerItem),
    ...(params.itemPrice != null ? { lastItemPrice: toDecimal(params.itemPrice) } : {}),
    lastUsedAt: new Date(),
  };
  await prisma.supplierItemAlias.upsert({
    where: { supplierId_normalizedLabel: { supplierId: params.supplierId, normalizedLabel } },
    update: { ...data, useCount: { increment: 1 } },
    create: { ...data, supplierId: params.supplierId, normalizedLabel, useCount: 1 },
  });
}

/** This supplier's remembered items, most used first (for the stock form). */
export async function supplierAliasOptions(supplierId: string) {
  const rows = await prisma.supplierItemAlias.findMany({
    where: { supplierId, material: { active: true } },
    orderBy: [{ lastUsedAt: "desc" }],
    take: 200,
  });
  return rows.map((a) => ({
    id: a.id,
    label: a.label,
    normalizedLabel: a.normalizedLabel,
    materialId: a.materialId,
    unitsPerItem: a.unitsPerItem.toString(),
    lastItemPrice: a.lastItemPrice?.toString() ?? null,
    useCount: a.useCount,
  }));
}

export async function deleteSupplierItemAlias(id: string): Promise<void> {
  await prisma.supplierItemAlias.deleteMany({ where: { id } });
}
