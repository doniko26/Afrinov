-- Croissance & revenus : paiement en ligne, achat protégé, codes promo, parrainage,
-- crédits de mise en avant, publicités en libre-service, statistiques, relances, analytics.
ALTER TYPE "PlanKind" ADD VALUE IF NOT EXISTS 'BOOST_PACK';
ALTER TYPE "AdPlacement" ADD VALUE IF NOT EXISTS 'FEED_INLINE';

CREATE TYPE "AdStatus" AS ENUM ('PENDING_PAYMENT', 'PENDING_REVIEW', 'ACTIVE', 'REJECTED');
CREATE TYPE "PaymentPurpose" AS ENUM ('PROMOTION', 'SUBSCRIPTION', 'ORDER', 'AD');
CREATE TYPE "PayinStatus" AS ENUM ('PENDING', 'PAID', 'FAILED', 'CANCELLED');
CREATE TYPE "EscrowStatus" AS ENUM ('HELD', 'RELEASED', 'PAID_OUT', 'REFUNDED');
CREATE TYPE "PromoKind" AS ENUM ('PERCENT', 'FIXED', 'BOOST_CREDITS');

ALTER TABLE "User" ADD COLUMN "boostCredits" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "referralCode" VARCHAR(12),
ADD COLUMN "referredById" TEXT,
ADD COLUMN "referralRewardedAt" TIMESTAMP(3),
ADD COLUMN "trialUsedAt" TIMESTAMP(3);

ALTER TABLE "Order" ADD COLUMN "isProtected" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "escrowStatus" "EscrowStatus",
ADD COLUMN "platformFee" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN "heldAt" TIMESTAMP(3),
ADD COLUMN "releasedAt" TIMESTAMP(3),
ADD COLUMN "payoutReference" TEXT,
ADD COLUMN "payoutAt" TIMESTAMP(3),
ADD COLUMN "refundReference" TEXT;

ALTER TABLE "Listing" ADD COLUMN "flagReasons" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "ListingPromotion" ADD COLUMN "paidWithCredit" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SubscriptionPlan" ADD COLUMN "includedBoosts" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "AdCampaign" ADD COLUMN "ownerId" TEXT,
ADD COLUMN "status" "AdStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN "rejectionReason" VARCHAR(300);

DROP INDEX IF EXISTS "AdCampaign_placement_isActive_startsAt_endsAt_idx";

CREATE TABLE "Payin" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "purpose" "PaymentPurpose" NOT NULL,
    "targetId" TEXT NOT NULL,
    "provider" VARCHAR(20) NOT NULL DEFAULT 'cinetpay',
    "transactionId" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "currencyCode" VARCHAR(3) NOT NULL,
    "status" "PayinStatus" NOT NULL DEFAULT 'PENDING',
    "paymentUrl" TEXT,
    "method" VARCHAR(30),
    "failureReason" VARCHAR(200),
    "paidAt" TIMESTAMP(3),
    "orderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payin_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PromoCode" (
    "id" TEXT NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "kind" "PromoKind" NOT NULL,
    "value" DECIMAL(18,2) NOT NULL,
    "currencyCode" VARCHAR(3),
    "maxUses" INTEGER,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "perUserLimit" INTEGER NOT NULL DEFAULT 1,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "note" VARCHAR(200),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PromoCode_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PromoRedemption" (
    "id" TEXT NOT NULL,
    "codeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "purpose" VARCHAR(20),
    "discount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PromoRedemption_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ListingDailyStat" (
    "listingId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "views" INTEGER NOT NULL DEFAULT 0,
    "contacts" INTEGER NOT NULL DEFAULT 0,
    "favorites" INTEGER NOT NULL DEFAULT 0,
    "phoneReveals" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ListingDailyStat_pkey" PRIMARY KEY ("listingId","day")
);

CREATE TABLE "NudgeLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" VARCHAR(40) NOT NULL,
    "key" VARCHAR(80) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NudgeLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AnalyticsEvent" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "userId" TEXT,
    "anonId" VARCHAR(64),
    "platform" VARCHAR(12),
    "props" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnalyticsEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "User_referralCode_key" ON "User"("referralCode");
CREATE INDEX "User_referredById_idx" ON "User"("referredById");
CREATE INDEX "Order_isProtected_escrowStatus_idx" ON "Order"("isProtected", "escrowStatus");
CREATE INDEX "Listing_status_publishedAt_idx" ON "Listing"("status", "publishedAt");
CREATE INDEX "Listing_sellerId_createdAt_idx" ON "Listing"("sellerId", "createdAt");
CREATE INDEX "AdCampaign_placement_isActive_status_startsAt_endsAt_idx" ON "AdCampaign"("placement", "isActive", "status", "startsAt", "endsAt");
CREATE INDEX "AdCampaign_ownerId_idx" ON "AdCampaign"("ownerId");
CREATE UNIQUE INDEX "Payin_transactionId_key" ON "Payin"("transactionId");
CREATE INDEX "Payin_userId_createdAt_idx" ON "Payin"("userId", "createdAt");
CREATE INDEX "Payin_purpose_targetId_idx" ON "Payin"("purpose", "targetId");
CREATE INDEX "Payin_status_createdAt_idx" ON "Payin"("status", "createdAt");
CREATE UNIQUE INDEX "PromoCode_code_key" ON "PromoCode"("code");
CREATE INDEX "PromoRedemption_codeId_userId_idx" ON "PromoRedemption"("codeId", "userId");
CREATE INDEX "ListingDailyStat_day_idx" ON "ListingDailyStat"("day");
CREATE UNIQUE INDEX "NudgeLog_userId_kind_key_key" ON "NudgeLog"("userId", "kind", "key");
CREATE INDEX "NudgeLog_createdAt_idx" ON "NudgeLog"("createdAt");
CREATE INDEX "AnalyticsEvent_name_createdAt_idx" ON "AnalyticsEvent"("name", "createdAt");
CREATE INDEX "AnalyticsEvent_createdAt_idx" ON "AnalyticsEvent"("createdAt");

ALTER TABLE "User" ADD CONSTRAINT "User_referredById_fkey" FOREIGN KEY ("referredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AdCampaign" ADD CONSTRAINT "AdCampaign_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Payin" ADD CONSTRAINT "Payin_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Payin" ADD CONSTRAINT "Payin_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PromoRedemption" ADD CONSTRAINT "PromoRedemption_codeId_fkey" FOREIGN KEY ("codeId") REFERENCES "PromoCode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PromoRedemption" ADD CONSTRAINT "PromoRedemption_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ListingDailyStat" ADD CONSTRAINT "ListingDailyStat_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
