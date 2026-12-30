-- AlterTable
ALTER TABLE "MatchEvent" ADD COLUMN "idempotencyKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "MatchEvent_idempotencyKey_key" ON "MatchEvent"("idempotencyKey");
