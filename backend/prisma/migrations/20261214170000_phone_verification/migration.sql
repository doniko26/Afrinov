-- Vérification du numéro de téléphone par WhatsApp
CREATE TABLE "PhoneVerification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "countryCode" TEXT,
    "channel" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "senderId" TEXT,
    "mismatchPhone" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PhoneVerification_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PhoneVerification_userId_createdAt_idx" ON "PhoneVerification"("userId", "createdAt");
CREATE INDEX "PhoneVerification_codeHash_idx" ON "PhoneVerification"("codeHash");
CREATE INDEX "PhoneVerification_senderId_idx" ON "PhoneVerification"("senderId");

ALTER TABLE "PhoneVerification" ADD CONSTRAINT "PhoneVerification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
