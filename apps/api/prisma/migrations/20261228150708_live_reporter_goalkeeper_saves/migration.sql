-- AlterEnum
ALTER TYPE "MatchEventType" ADD VALUE 'GOALKEEPER_SAVE';

-- AlterTable
ALTER TABLE "MatchLineup" ADD COLUMN     "isGoalkeeper" BOOLEAN NOT NULL DEFAULT false;
