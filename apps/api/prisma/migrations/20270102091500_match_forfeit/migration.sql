-- AlterTable
ALTER TABLE "MatchResult"
ADD COLUMN "isForfeit" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "forfeitedTeamId" TEXT,
ADD COLUMN "forfeitReason" TEXT;

-- AddForeignKey
ALTER TABLE "MatchResult"
ADD CONSTRAINT "MatchResult_forfeitedTeamId_fkey"
FOREIGN KEY ("forfeitedTeamId") REFERENCES "Team"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
