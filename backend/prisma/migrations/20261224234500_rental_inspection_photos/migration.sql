-- État des lieux d'une location : photos privées, à l'entrée et à la sortie.
CREATE TYPE "InspectionPhase" AS ENUM ('IN', 'OUT');

CREATE TABLE "OrderInspectionPhoto" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "authorId" TEXT NOT NULL,
  "phase" "InspectionPhase" NOT NULL,
  "key" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OrderInspectionPhoto_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "OrderInspectionPhoto_orderId_phase_idx" ON "OrderInspectionPhoto"("orderId", "phase");

ALTER TABLE "OrderInspectionPhoto" ADD CONSTRAINT "OrderInspectionPhoto_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
