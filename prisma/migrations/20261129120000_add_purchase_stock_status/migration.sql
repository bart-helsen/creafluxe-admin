-- Stock follow-up on purchase invoices: a confirmed MATERIALS invoice waits
-- until its material is booked into stock (or you skip it).

-- CreateEnum
CREATE TYPE "PurchaseStockStatus" AS ENUM ('NOT_NEEDED', 'PENDING', 'BOOKED', 'SKIPPED');

-- AlterTable
ALTER TABLE "PurchaseInvoice" ADD COLUMN     "stockRemindedAt" TIMESTAMP(3),
ADD COLUMN     "stockStatus" "PurchaseStockStatus" NOT NULL DEFAULT 'NOT_NEEDED',
ADD COLUMN     "stockStatusChangedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "PurchaseInvoice_stockStatus_idx" ON "PurchaseInvoice"("stockStatus");

-- Backfill: invoices that already have stock booked on them are BOOKED.
UPDATE "PurchaseInvoice" p
SET "stockStatus" = 'BOOKED'
WHERE EXISTS (SELECT 1 FROM "StockMovement" m WHERE m."purchaseInvoiceId" = p."id");

-- Confirmed materials invoices not yet in Dexxter and without stock start as
-- PENDING. Invoices already in Dexxter stay NOT_NEEDED, so the history does
-- not turn into a pile of reminders.
UPDATE "PurchaseInvoice"
SET "stockStatus" = 'PENDING'
WHERE "stockStatus" = 'NOT_NEEDED'
  AND "status" = 'CHECKED'
  AND "category" = 'MATERIALS';
