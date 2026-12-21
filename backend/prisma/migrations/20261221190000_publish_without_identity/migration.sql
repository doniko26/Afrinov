-- [21/12/2026] Publication SANS vérification d'identité préalable.
-- 1) Les annonces qui attendaient la validation d'une pièce sont mises en ligne (sauf celles signalées par les filtres
--    automatiques ou déjà refusées, qui restent en attente de relecture) ;
-- 2) les fiches professionnelles retenues pour la même raison sont publiées ;
-- 3) l'exigence d'identité pour publier est désactivée (réglage global + options par pays).
-- Aucune colonne ni table modifiée : uniquement des valeurs. Relançable sans erreur.

UPDATE "Listing"
   SET "status" = 'ACTIVE',
       "awaitingIdentity" = false,
       "publishedAt" = COALESCE("publishedAt", NOW())
 WHERE "awaitingIdentity" = true
   AND "status" = 'PENDING_REVIEW'
   AND "deletedAt" IS NULL
   AND "isFlagged" = false
   AND "rejectionReason" IS NULL;

UPDATE "Listing" SET "awaitingIdentity" = false WHERE "awaitingIdentity" = true;

UPDATE "ProProfile"
   SET "status" = 'PUBLISHED',
       "awaitingIdentity" = false,
       "publishedAt" = COALESCE("publishedAt", NOW())
 WHERE "awaitingIdentity" = true
   AND "status" = 'PENDING_REVIEW'
   AND "isFlagged" = false
   AND "rejectionReason" IS NULL;

UPDATE "ProProfile" SET "awaitingIdentity" = false WHERE "awaitingIdentity" = true;

UPDATE "AppSetting" SET "value" = 'false'::jsonb, "updatedAt" = NOW() WHERE "key" = 'verification.requiredToPublish';

UPDATE "CountryPack" SET "identityToPublish" = NULL, "businessDocsRequired" = NULL;
