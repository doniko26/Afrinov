-- Pack pays + paiement diaspora : règles par pays, location / réservation à distance,
-- paiement depuis l'étranger (taux de change figé), comptes de versement, remise des clés par code.
CREATE TYPE "PackStatus" AS ENUM ('DRAFT', 'ACTIVE', 'SUSPENDED');
CREATE TYPE "EscrowMode" AS ENUM ('DISABLED', 'PLATFORM', 'PROVIDER');
CREATE TYPE "OrderKind" AS ENUM ('PURCHASE', 'RENTAL', 'RESERVATION');
CREATE TYPE "PayoutMethod" AS ENUM ('ORANGE_MONEY', 'MTN_MOMO', 'WAVE', 'MOOV_MONEY', 'BANK', 'OTHER');

CREATE TABLE "CountryPack" (
    "countryCode" VARCHAR(2) NOT NULL,
    "status" "PackStatus" NOT NULL DEFAULT 'DRAFT',
    "listingEnabled" BOOLEAN NOT NULL DEFAULT true,
    "residenceEnabled" BOOLEAN NOT NULL DEFAULT true,
    "payFromEnabled" BOOLEAN NOT NULL DEFAULT false,
    "payToEnabled" BOOLEAN NOT NULL DEFAULT true,
    "chargeCurrency" VARCHAR(3),
    "payChannels" JSONB NOT NULL DEFAULT '[]',
    "provider" VARCHAR(20),
    "payoutMethods" JSONB NOT NULL DEFAULT '[]',
    "escrowMode" "EscrowMode" NOT NULL DEFAULT 'PLATFORM',
    "minPaymentPivot" DECIMAL(18,2) NOT NULL DEFAULT 5,
    "maxPaymentPivot" DECIMAL(18,2) NOT NULL DEFAULT 10000,
    "kycThresholdPivot" DECIMAL(18,2) NOT NULL DEFAULT 300,
    "diasporaFeePct" DECIMAL(5,2) NOT NULL DEFAULT 2.5,
    "fxMarkupPct" DECIMAL(5,2) NOT NULL DEFAULT 1,
    "reservationPct" DECIMAL(5,2) NOT NULL DEFAULT 10,
    "identityToPublish" BOOLEAN,
    "selfieRequired" BOOLEAN,
    "businessDocsRequired" BOOLEAN,
    "legal" JSONB NOT NULL DEFAULT '{}',
    "compliance" JSONB NOT NULL DEFAULT '[]',
    "notes" VARCHAR(2000),
    "activatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CountryPack_pkey" PRIMARY KEY ("countryCode")
);

CREATE TABLE "PayoutAccount" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "method" "PayoutMethod" NOT NULL,
    "countryCode" VARCHAR(2),
    "holderName" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(30),
    "bankName" VARCHAR(120),
    "iban" VARCHAR(40),
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayoutAccount_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Order" ADD COLUMN "kind" "OrderKind" NOT NULL DEFAULT 'PURCHASE',
ADD COLUMN "periods" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "securityDeposit" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN "payerCountryCode" VARCHAR(2),
ADD COLUMN "isDiaspora" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "onSiteName" VARCHAR(120),
ADD COLUMN "onSitePhone" VARCHAR(30),
ADD COLUMN "onSiteRelation" VARCHAR(60),
ADD COLUMN "handoverAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "handoverAt" TIMESTAMP(3),
ADD COLUMN "releaseAfter" TIMESTAMP(3),
ADD COLUMN "payoutAccountId" TEXT;

ALTER TABLE "Payin" ADD COLUMN "payerCountryCode" VARCHAR(2),
ADD COLUMN "channel" VARCHAR(20),
ADD COLUMN "baseAmount" DECIMAL(18,2),
ADD COLUMN "baseCurrency" VARCHAR(3),
ADD COLUMN "fxRate" DECIMAL(18,8),
ADD COLUMN "feeAmount" DECIMAL(18,2),
ADD COLUMN "expiresAt" TIMESTAMP(3),
ADD COLUMN "externalId" VARCHAR(120),
ADD COLUMN "declaredAt" TIMESTAMP(3),
ADD COLUMN "proofRef" VARCHAR(120);

CREATE INDEX "CountryPack_status_idx" ON "CountryPack"("status");
CREATE INDEX "PayoutAccount_userId_idx" ON "PayoutAccount"("userId");
CREATE INDEX "Order_isDiaspora_escrowStatus_idx" ON "Order"("isDiaspora", "escrowStatus");
CREATE INDEX "Order_releaseAfter_idx" ON "Order"("releaseAfter");

ALTER TABLE "CountryPack" ADD CONSTRAINT "CountryPack_countryCode_fkey" FOREIGN KEY ("countryCode") REFERENCES "Country"("code") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PayoutAccount" ADD CONSTRAINT "PayoutAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Order" ADD CONSTRAINT "Order_payoutAccountId_fkey" FOREIGN KEY ("payoutAccountId") REFERENCES "PayoutAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
