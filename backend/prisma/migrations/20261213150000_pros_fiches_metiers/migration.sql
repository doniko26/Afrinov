-- Fiches métiers : artisans, techniciens, bricoleurs… (annuaire filtrable + demandes envoyées à plusieurs artisans)
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'PRO_REQUEST';
ALTER TYPE "ReviewContext" ADD VALUE IF NOT EXISTS 'PRO';

CREATE TYPE "ProProfileStatus" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'PAUSED', 'REJECTED', 'SUSPENDED');
CREATE TYPE "ProAvailability" AS ENUM ('AVAILABLE_NOW', 'THIS_WEEK', 'BUSY');
CREATE TYPE "ProPriceUnit" AS ENUM ('HOUR', 'DAY', 'JOB', 'SQM', 'QUOTE');
CREATE TYPE "ProUrgency" AS ENUM ('URGENT', 'THIS_WEEK', 'FLEXIBLE');
CREATE TYPE "ProRequestStatus" AS ENUM ('OPEN', 'HIRED', 'CANCELLED', 'EXPIRED');
CREATE TYPE "ProTargetStatus" AS ENUM ('SENT', 'VIEWED', 'ACCEPTED', 'QUOTED', 'DECLINED', 'HIRED', 'NOT_RETAINED', 'EXPIRED', 'WITHDRAWN');

CREATE TABLE "TradeCategory" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "parentId" TEXT,
    "name" JSONB NOT NULL,
    "icon" TEXT NOT NULL DEFAULT 'hammer-wrench',
    "suggestedSkills" JSONB NOT NULL DEFAULT '{}',
    "suggestedServices" JSONB NOT NULL DEFAULT '{}',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TradeCategory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "ProProfileStatus" NOT NULL DEFAULT 'DRAFT',
    "businessName" VARCHAR(80),
    "headline" VARCHAR(120) NOT NULL,
    "about" VARCHAR(2000) NOT NULL,
    "primaryTradeId" TEXT NOT NULL,
    "extraTradeIds" TEXT[],
    "yearsExperience" INTEGER NOT NULL DEFAULT 0,
    "teamSize" INTEGER NOT NULL DEFAULT 1,
    "countryCode" VARCHAR(2) NOT NULL,
    "cityId" TEXT,
    "neighborhood" VARCHAR(80),
    "serviceRadiusKm" INTEGER,
    "travels" BOOLEAN NOT NULL DEFAULT true,
    "emergency" BOOLEAN NOT NULL DEFAULT false,
    "ownTools" BOOLEAN NOT NULL DEFAULT true,
    "priceFrom" DECIMAL(18,2),
    "priceUnit" "ProPriceUnit" NOT NULL DEFAULT 'QUOTE',
    "currencyCode" VARCHAR(3) NOT NULL DEFAULT 'XOF',
    "availability" "ProAvailability" NOT NULL DEFAULT 'AVAILABLE_NOW',
    "availabilityNote" VARCHAR(120),
    "languages" TEXT[],
    "skills" TEXT[],
    "services" TEXT[],
    "whatsapp" VARCHAR(30),
    "isFlagged" BOOLEAN NOT NULL DEFAULT false,
    "flagReasons" TEXT[],
    "awaitingIdentity" BOOLEAN NOT NULL DEFAULT false,
    "rejectionReason" VARCHAR(300),
    "publishedAt" TIMESTAMP(3),
    "featuredUntil" TIMESTAMP(3),
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "requestCount" INTEGER NOT NULL DEFAULT 0,
    "respondedCount" INTEGER NOT NULL DEFAULT 0,
    "hiredCount" INTEGER NOT NULL DEFAULT 0,
    "avgResponseMinutes" INTEGER,
    "ratingAvg" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "ratingCount" INTEGER NOT NULL DEFAULT 0,
    "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProProfile_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProPhoto" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "thumbUrl" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "caption" VARCHAR(120),
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProPhoto_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProExperience" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "company" VARCHAR(120),
    "description" VARCHAR(600),
    "startYear" INTEGER NOT NULL,
    "endYear" INTEGER,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProExperience_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProCertification" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "issuer" VARCHAR(120),
    "year" INTEGER,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProCertification_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProRequest" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "tradeId" TEXT NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "description" VARCHAR(2000) NOT NULL,
    "countryCode" VARCHAR(2) NOT NULL,
    "cityId" TEXT,
    "neighborhood" VARCHAR(80),
    "urgency" "ProUrgency" NOT NULL DEFAULT 'FLEXIBLE',
    "budgetMax" DECIMAL(18,2),
    "currencyCode" VARCHAR(3),
    "photoUrls" TEXT[],
    "status" "ProRequestStatus" NOT NULL DEFAULT 'OPEN',
    "hiredTargetId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "nudgedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProRequestTarget" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "proUserId" TEXT NOT NULL,
    "status" "ProTargetStatus" NOT NULL DEFAULT 'SENT',
    "viewedAt" TIMESTAMP(3),
    "respondedAt" TIMESTAMP(3),
    "responseMessage" VARCHAR(1000),
    "quoteAmount" DECIMAL(18,2),
    "quoteCurrency" VARCHAR(3),
    "conversationId" TEXT,
    "reminderSentAt" TIMESTAMP(3),
    "hiredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProRequestTarget_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TradeCategory_key_key" ON "TradeCategory"("key");
CREATE INDEX "TradeCategory_parentId_sortOrder_idx" ON "TradeCategory"("parentId", "sortOrder");
CREATE UNIQUE INDEX "ProProfile_userId_key" ON "ProProfile"("userId");
CREATE INDEX "ProProfile_status_countryCode_cityId_idx" ON "ProProfile"("status", "countryCode", "cityId");
CREATE INDEX "ProProfile_primaryTradeId_status_idx" ON "ProProfile"("primaryTradeId", "status");
CREATE INDEX "ProProfile_status_ratingAvg_idx" ON "ProProfile"("status", "ratingAvg");
CREATE INDEX "ProPhoto_profileId_position_idx" ON "ProPhoto"("profileId", "position");
CREATE INDEX "ProExperience_profileId_position_idx" ON "ProExperience"("profileId", "position");
CREATE INDEX "ProCertification_profileId_position_idx" ON "ProCertification"("profileId", "position");
CREATE UNIQUE INDEX "ProRequest_reference_key" ON "ProRequest"("reference");
CREATE UNIQUE INDEX "ProRequest_hiredTargetId_key" ON "ProRequest"("hiredTargetId");
CREATE INDEX "ProRequest_clientId_status_createdAt_idx" ON "ProRequest"("clientId", "status", "createdAt");
CREATE INDEX "ProRequest_status_expiresAt_idx" ON "ProRequest"("status", "expiresAt");
CREATE UNIQUE INDEX "ProRequestTarget_requestId_profileId_key" ON "ProRequestTarget"("requestId", "profileId");
CREATE INDEX "ProRequestTarget_proUserId_status_createdAt_idx" ON "ProRequestTarget"("proUserId", "status", "createdAt");
CREATE INDEX "ProRequestTarget_status_createdAt_idx" ON "ProRequestTarget"("status", "createdAt");

ALTER TABLE "TradeCategory" ADD CONSTRAINT "TradeCategory_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "TradeCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ProProfile" ADD CONSTRAINT "ProProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProProfile" ADD CONSTRAINT "ProProfile_primaryTradeId_fkey" FOREIGN KEY ("primaryTradeId") REFERENCES "TradeCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProProfile" ADD CONSTRAINT "ProProfile_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ProPhoto" ADD CONSTRAINT "ProPhoto_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "ProProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProExperience" ADD CONSTRAINT "ProExperience_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "ProProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProCertification" ADD CONSTRAINT "ProCertification_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "ProProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProRequest" ADD CONSTRAINT "ProRequest_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProRequest" ADD CONSTRAINT "ProRequest_tradeId_fkey" FOREIGN KEY ("tradeId") REFERENCES "TradeCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProRequest" ADD CONSTRAINT "ProRequest_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ProRequestTarget" ADD CONSTRAINT "ProRequestTarget_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "ProRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProRequestTarget" ADD CONSTRAINT "ProRequestTarget_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "ProProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProRequestTarget" ADD CONSTRAINT "ProRequestTarget_proUserId_fkey" FOREIGN KEY ("proUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Les installations existantes ont déjà une liste de notifications push enregistrée : on y ajoute le nouveau type.
UPDATE "AppSetting" SET "value" = "value" || '["PRO_REQUEST"]'::jsonb
WHERE "key" = 'notifications.pushTypes' AND jsonb_typeof("value") = 'array' AND NOT ("value" ? 'PRO_REQUEST');
