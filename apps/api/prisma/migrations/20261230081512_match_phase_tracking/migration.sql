-- CreateEnum
CREATE TYPE "MatchPhase" AS ENUM ('NOT_STARTED', 'FIRST_HALF', 'HALF_TIME', 'SECOND_HALF', 'FULL_TIME');

-- CreateEnum
CREATE TYPE "MatchPeriod" AS ENUM ('FIRST_HALF', 'SECOND_HALF');

-- AlterTable
ALTER TABLE "Fixture" ADD COLUMN     "firstHalfStartedAt" TIMESTAMP(3),
ADD COLUMN     "fullTimeAt" TIMESTAMP(3),
ADD COLUMN     "halfTimeAt" TIMESTAMP(3),
ADD COLUMN     "phase" "MatchPhase" NOT NULL DEFAULT 'NOT_STARTED',
ADD COLUMN     "secondHalfStartedAt" TIMESTAMP(3);

UPDATE "Fixture" SET "phase" = 'FIRST_HALF' WHERE "status" = 'IN_PROGRESS';
UPDATE "Fixture" SET "phase" = 'FULL_TIME' WHERE "status" IN ('AWAITING_RESULT', 'COMPLETED');

-- AlterTable
ALTER TABLE "MatchEvent" ADD COLUMN     "period" "MatchPeriod" NOT NULL DEFAULT 'FIRST_HALF';
