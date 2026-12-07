-- CreateEnum
CREATE TYPE "VtuReversalRequestStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'RESOLVED_REFUNDED', 'REJECTED', 'CLOSED_NO_REFUND');

-- CreateTable
CREATE TABLE "VtuReversalRequest" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "message" TEXT,
    "status" "VtuReversalRequestStatus" NOT NULL DEFAULT 'OPEN',
    "adminNote" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VtuReversalRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VtuReversalRequest_transactionId_key" ON "VtuReversalRequest"("transactionId");

-- CreateIndex
CREATE INDEX "VtuReversalRequest_vendorId_status_createdAt_idx" ON "VtuReversalRequest"("vendorId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "VtuReversalRequest_status_createdAt_idx" ON "VtuReversalRequest"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "VtuReversalRequest" ADD CONSTRAINT "VtuReversalRequest_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "VendorProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VtuReversalRequest" ADD CONSTRAINT "VtuReversalRequest_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "VtuTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VtuReversalRequest" ADD CONSTRAINT "VtuReversalRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
