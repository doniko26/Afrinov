-- Profil complet : fonction et adresse postale (comptes de gestion et clients)
ALTER TABLE "User" ADD COLUMN "jobTitle" VARCHAR(80),
ADD COLUMN "addressLine" VARCHAR(200),
ADD COLUMN "neighborhood" VARCHAR(120),
ADD COLUMN "postalCode" VARCHAR(20);
