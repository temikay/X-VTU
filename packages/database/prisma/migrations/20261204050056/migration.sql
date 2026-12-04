-- CreateTable
CREATE TABLE "WalletFunding" (
    "id" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "amountKobo" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "status" "PaymentStatus" NOT NULL DEFAULT 'INITIATED',
    "gatewayReference" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "creditedAt" TIMESTAMP(3),
    "rawProviderData" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WalletFunding_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WalletFunding_reference_key" ON "WalletFunding"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "WalletFunding_gatewayReference_key" ON "WalletFunding"("gatewayReference");

-- CreateIndex
CREATE INDEX "WalletFunding_vendorId_createdAt_idx" ON "WalletFunding"("vendorId", "createdAt");

-- CreateIndex
CREATE INDEX "WalletFunding_status_createdAt_idx" ON "WalletFunding"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "WalletFunding" ADD CONSTRAINT "WalletFunding_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "VendorProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
