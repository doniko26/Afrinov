-- Pont Occa'Z GO : colis rattaché à une commande. Additif (nouvelle table).
CREATE TABLE "GoParcelLink" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "trackingNumber" TEXT NOT NULL,
  "linkedById" TEXT NOT NULL,
  "lastStatus" VARCHAR(40),
  "lastOutcome" VARCHAR(12) NOT NULL DEFAULT 'ACTIVE',
  "lastHeadline" VARCHAR(200),
  "pickupCity" VARCHAR(120),
  "deliveryCity" VARCHAR(120),
  "driverFirstName" VARCHAR(80),
  "progress" JSONB,
  "lastCheckedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GoParcelLink_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "GoParcelLink_orderId_key" ON "GoParcelLink"("orderId");
CREATE UNIQUE INDEX "GoParcelLink_trackingNumber_key" ON "GoParcelLink"("trackingNumber");
CREATE INDEX "GoParcelLink_lastOutcome_lastCheckedAt_idx" ON "GoParcelLink"("lastOutcome", "lastCheckedAt");
ALTER TABLE "GoParcelLink" ADD CONSTRAINT "GoParcelLink_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
