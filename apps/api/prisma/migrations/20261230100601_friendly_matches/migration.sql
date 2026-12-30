-- CreateEnum
CREATE TYPE "FriendlyMatchEventType" AS ENUM ('GOAL');

-- CreateEnum
CREATE TYPE "FriendlyTeamSide" AS ENUM ('HOME', 'AWAY');

-- CreateTable
CREATE TABLE "FriendlyMatch" (
    "id" TEXT NOT NULL,
    "homeTeamName" TEXT NOT NULL,
    "awayTeamName" TEXT NOT NULL,
    "matchDate" TIMESTAMP(3),
    "kickOffTime" TEXT,
    "venue" TEXT,
    "status" "FixtureStatus" NOT NULL DEFAULT 'SCHEDULED',
    "phase" "MatchPhase" NOT NULL DEFAULT 'NOT_STARTED',
    "firstHalfStartedAt" TIMESTAMP(3),
    "halfTimeAt" TIMESTAMP(3),
    "secondHalfStartedAt" TIMESTAMP(3),
    "fullTimeAt" TIMESTAMP(3),
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FriendlyMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FriendlyMatchResult" (
    "id" TEXT NOT NULL,
    "friendlyMatchId" TEXT NOT NULL,
    "homeGoals" INTEGER NOT NULL DEFAULT 0,
    "awayGoals" INTEGER NOT NULL DEFAULT 0,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FriendlyMatchResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FriendlyMatchEvent" (
    "id" TEXT NOT NULL,
    "friendlyMatchId" TEXT NOT NULL,
    "side" "FriendlyTeamSide" NOT NULL,
    "type" "FriendlyMatchEventType" NOT NULL,
    "period" "MatchPeriod" NOT NULL,
    "minute" INTEGER NOT NULL,
    "addedTime" INTEGER,
    "scorerName" TEXT,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FriendlyMatchEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FriendlyMatchResult_friendlyMatchId_key" ON "FriendlyMatchResult"("friendlyMatchId");

-- CreateIndex
CREATE INDEX "FriendlyMatchEvent_friendlyMatchId_minute_idx" ON "FriendlyMatchEvent"("friendlyMatchId", "minute");

-- AddForeignKey
ALTER TABLE "FriendlyMatch" ADD CONSTRAINT "FriendlyMatch_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FriendlyMatch" ADD CONSTRAINT "FriendlyMatch_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FriendlyMatchResult" ADD CONSTRAINT "FriendlyMatchResult_friendlyMatchId_fkey" FOREIGN KEY ("friendlyMatchId") REFERENCES "FriendlyMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FriendlyMatchEvent" ADD CONSTRAINT "FriendlyMatchEvent_friendlyMatchId_fkey" FOREIGN KEY ("friendlyMatchId") REFERENCES "FriendlyMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FriendlyMatchEvent" ADD CONSTRAINT "FriendlyMatchEvent_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
