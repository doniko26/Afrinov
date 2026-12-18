-- Location de véhicules : tarifs jour / semaine / mois, réservations et dates bloquées (ajout uniquement)
CREATE TYPE "RentalBookingStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'COMPLETED', 'EXPIRED');

CREATE TABLE "RentalOffer" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "pricePerDay" DECIMAL(18,2) NOT NULL,
    "pricePerWeek" DECIMAL(18,2),
    "pricePerMonth" DECIMAL(18,2),
    "securityDeposit" DECIMAL(18,2),
    "minDays" INTEGER NOT NULL DEFAULT 1,
    "maxDays" INTEGER NOT NULL DEFAULT 90,
    "withDriver" BOOLEAN NOT NULL DEFAULT false,
    "mileageLimitKm" INTEGER,
    "pickupNote" VARCHAR(300),
    "instantBooking" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RentalOffer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RentalBooking" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "renterId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "days" INTEGER NOT NULL,
    "currencyCode" VARCHAR(3) NOT NULL,
    "totalAmount" DECIMAL(18,2) NOT NULL,
    "securityDeposit" DECIMAL(18,2),
    "breakdown" JSONB NOT NULL DEFAULT '{}',
    "status" "RentalBookingStatus" NOT NULL DEFAULT 'PENDING',
    "message" VARCHAR(500),
    "declineReason" VARCHAR(500),
    "respondedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RentalBooking_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RentalBlock" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "note" VARCHAR(200),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RentalBlock_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RentalOffer_listingId_key" ON "RentalOffer"("listingId");
CREATE UNIQUE INDEX "RentalBooking_reference_key" ON "RentalBooking"("reference");
CREATE INDEX "RentalBooking_listingId_status_startDate_endDate_idx" ON "RentalBooking"("listingId", "status", "startDate", "endDate");
CREATE INDEX "RentalBooking_renterId_createdAt_idx" ON "RentalBooking"("renterId", "createdAt");
CREATE INDEX "RentalBooking_ownerId_status_createdAt_idx" ON "RentalBooking"("ownerId", "status", "createdAt");
CREATE INDEX "RentalBlock_listingId_startDate_endDate_idx" ON "RentalBlock"("listingId", "startDate", "endDate");

ALTER TABLE "RentalOffer" ADD CONSTRAINT "RentalOffer_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RentalBooking" ADD CONSTRAINT "RentalBooking_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RentalBooking" ADD CONSTRAINT "RentalBooking_renterId_fkey" FOREIGN KEY ("renterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RentalBooking" ADD CONSTRAINT "RentalBooking_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RentalBlock" ADD CONSTRAINT "RentalBlock_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
