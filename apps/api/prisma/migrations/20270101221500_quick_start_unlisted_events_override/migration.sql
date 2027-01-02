-- AlterTable
ALTER TABLE "MatchEvent"
ADD COLUMN "unlistedPlayerName" TEXT,
ADD COLUMN "unlistedRelatedPlayerName" TEXT;

-- AlterTable
ALTER TABLE "MatchResult"
ADD COLUMN "statsOverrideReason" TEXT,
ADD COLUMN "statsOverriddenById" TEXT;

-- AddForeignKey
ALTER TABLE "MatchResult"
ADD CONSTRAINT "MatchResult_statsOverriddenById_fkey"
FOREIGN KEY ("statsOverriddenById") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
