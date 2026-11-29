-- How suppliers name items on their invoices, mapped to your materials with a
-- conversion to the material's unit. Learned when booking stock from an invoice.

-- CreateTable
CREATE TABLE "SupplierItemAlias" (
    "id" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "normalizedLabel" TEXT NOT NULL,
    "unitsPerItem" DECIMAL(12,4) NOT NULL DEFAULT 1,
    "lastItemPrice" DECIMAL(10,4),
    "useCount" INTEGER NOT NULL DEFAULT 0,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierItemAlias_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SupplierItemAlias_materialId_idx" ON "SupplierItemAlias"("materialId");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierItemAlias_supplierId_normalizedLabel_key" ON "SupplierItemAlias"("supplierId", "normalizedLabel");

-- AddForeignKey
ALTER TABLE "SupplierItemAlias" ADD CONSTRAINT "SupplierItemAlias_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierItemAlias" ADD CONSTRAINT "SupplierItemAlias_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE CASCADE ON UPDATE CASCADE;
