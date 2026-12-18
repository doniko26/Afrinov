-- Empreinte perceptuelle des photos d'annonce (détection de photos reprises). Additif : colonnes nulles / vides par défaut.
ALTER TABLE "ListingImage" ADD COLUMN "phash" TEXT;
ALTER TABLE "ListingImage" ADD COLUMN "phashBands" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
CREATE INDEX "ListingImage_phashBands_idx" ON "ListingImage" USING GIN ("phashBands");
