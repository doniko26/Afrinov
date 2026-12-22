-- [22/12/2026] Connexion par numéro de téléphone + code secret à 6 chiffres.
-- 1) Le code secret (haché) est porté par le compte ; 2) la preuve du numéro par WhatsApp avant la création
--    du compte (ou pour définir un nouveau code secret) a sa propre table.
ALTER TABLE "User" ADD COLUMN "pinHash" TEXT;

CREATE TABLE "PhoneChallenge" (
    "id" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "countryCode" VARCHAR(2) NOT NULL,
    "channel" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "senderId" TEXT,
    "mismatchPhone" TEXT,
    "locale" VARCHAR(2) NOT NULL DEFAULT 'fr',
    "ip" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PhoneChallenge_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PhoneChallenge_phone_createdAt_idx" ON "PhoneChallenge"("phone", "createdAt");
CREATE INDEX "PhoneChallenge_codeHash_idx" ON "PhoneChallenge"("codeHash");
CREATE INDEX "PhoneChallenge_senderId_idx" ON "PhoneChallenge"("senderId");
