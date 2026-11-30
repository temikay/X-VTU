/*
  Warnings:

  - A unique constraint covering the columns `[idempotencyKey]` on the table `VtuTransaction` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `updatedAt` to the `VtuTransaction` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "VtuTransaction" ADD COLUMN     "completedAt" TIMESTAMP(3),
ADD COLUMN     "failureReason" TEXT,
ADD COLUMN     "idempotencyKey" TEXT,
ADD COLUMN     "providerResponse" JSONB,
ADD COLUMN     "reversedAt" TIMESTAMP(3),
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "VtuTransaction_idempotencyKey_key" ON "VtuTransaction"("idempotencyKey");

-- CreateIndex
CREATE INDEX "VtuTransaction_vendorId_status_createdAt_idx" ON "VtuTransaction"("vendorId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "VtuTransaction_status_createdAt_idx" ON "VtuTransaction"("status", "createdAt");
