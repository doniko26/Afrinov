-- Caution de location gardée par Occa'Z Market jusqu'à la fin de la location (achats protégés).
-- Les commandes déjà terminées ne sont pas touchées : leur caution a été versée avec le reste (depositStatus vide).
CREATE TYPE "DepositStatus" AS ENUM ('HELD', 'CLAIMED', 'DISPUTED', 'TO_SETTLE', 'SETTLED');

ALTER TABLE "Order"
  ADD COLUMN "depositStatus" "DepositStatus",
  ADD COLUMN "rentalEndsAt" TIMESTAMP(3),
  ADD COLUMN "depositDueAt" TIMESTAMP(3),
  ADD COLUMN "depositRetained" DECIMAL(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN "depositClaimReason" VARCHAR(1000),
  ADD COLUMN "depositTenantNote" VARCHAR(1000),
  ADD COLUMN "depositDecisionNote" VARCHAR(1000),
  ADD COLUMN "depositReference" TEXT,
  ADD COLUMN "depositSettledAt" TIMESTAMP(3);

CREATE INDEX "Order_depositStatus_depositDueAt_idx" ON "Order"("depositStatus", "depositDueAt");
