-- Code par e-mail à la connexion des administrateurs
ALTER TYPE "OtpPurpose" ADD VALUE IF NOT EXISTS 'ADMIN_LOGIN';
ALTER TABLE "Session" ADD COLUMN "mfaAt" TIMESTAMP(3);
