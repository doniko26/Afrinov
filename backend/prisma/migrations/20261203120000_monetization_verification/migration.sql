-- Monétisation (abonnements, publicités, commission livraison) et vérification renforcée (identité + entreprise)
CREATE TYPE "PlanKind" AS ENUM ('PRO', 'RECRUITER');
CREATE TYPE "SubscriptionStatus" AS ENUM ('PENDING_PAYMENT', 'ACTIVE', 'EXPIRED', 'CANCELLED');
CREATE TYPE "AdPlacement" AS ENUM ('HOME_TOP', 'SEARCH_TOP', 'LISTING_BOTTOM');

ALTER TABLE "IdentityDocument" ADD COLUMN "challengeCode" TEXT,
ADD COLUMN "checklist" JSONB;

ALTER TABLE "Listing" ADD COLUMN "awaitingIdentity" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DeliveryRequest" ADD COLUMN "platformFee" DECIMAL(18,2);

CREATE TABLE "BusinessDocument" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "docType" TEXT NOT NULL,
    "number" TEXT,
    "fileKey" TEXT NOT NULL,
    "status" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "rejectionReason" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BusinessDocument_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SubscriptionPlan" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "kind" "PlanKind" NOT NULL,
    "name" JSONB NOT NULL,
    "description" JSONB,
    "durationDays" INTEGER NOT NULL,
    "price" DECIMAL(18,2) NOT NULL,
    "currencyCode" VARCHAR(3) NOT NULL,
    "maxActiveListings" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriptionPlan_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Subscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "amount" DECIMAL(18,2) NOT NULL,
    "currencyCode" VARCHAR(3) NOT NULL,
    "paymentMethod" "PaymentMethod" NOT NULL,
    "paymentReference" TEXT,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "validatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AdCampaign" (
    "id" TEXT NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "advertiser" VARCHAR(120) NOT NULL,
    "contact" VARCHAR(120),
    "imageUrl" TEXT NOT NULL,
    "imageKey" TEXT,
    "targetUrl" TEXT,
    "placement" "AdPlacement" NOT NULL DEFAULT 'HOME_TOP',
    "countryCode" VARCHAR(2),
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "priceAmount" DECIMAL(18,2),
    "currencyCode" VARCHAR(3),
    "notes" VARCHAR(500),
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdCampaign_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "BusinessDocument_status_idx" ON "BusinessDocument"("status");
CREATE INDEX "BusinessDocument_userId_idx" ON "BusinessDocument"("userId");
CREATE UNIQUE INDEX "SubscriptionPlan_key_key" ON "SubscriptionPlan"("key");
CREATE INDEX "Subscription_userId_status_endsAt_idx" ON "Subscription"("userId", "status", "endsAt");
CREATE INDEX "Subscription_status_idx" ON "Subscription"("status");
CREATE INDEX "AdCampaign_placement_isActive_startsAt_endsAt_idx" ON "AdCampaign"("placement", "isActive", "startsAt", "endsAt");

ALTER TABLE "BusinessDocument" ADD CONSTRAINT "BusinessDocument_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "SubscriptionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
