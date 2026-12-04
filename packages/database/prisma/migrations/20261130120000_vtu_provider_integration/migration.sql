-- Additive provider-integration fields + per-vendor idempotency.
-- No data is rewritten. Review with `prisma migrate dev` / `prisma migrate diff` before applying.

ALTER TABLE "VtuTransaction"
  ADD COLUMN "providerRequestId" TEXT,
  ADD COLUMN "network" TEXT,
  ADD COLUMN "productCode" TEXT,
  ADD COLUMN "providerStatus" TEXT,
  ADD COLUMN "lastVerifiedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "VtuTransaction_providerRequestId_key" ON "VtuTransaction"("providerRequestId");

-- Idempotency keys become unique per vendor instead of globally.
DROP INDEX "VtuTransaction_idempotencyKey_key";
CREATE UNIQUE INDEX "VtuTransaction_vendorId_idempotencyKey_key" ON "VtuTransaction"("vendorId", "idempotencyKey");
