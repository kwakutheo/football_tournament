-- CreateTable
CREATE TABLE "TieBreakerRuling" (
    "id" TEXT NOT NULL,
    "competitionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "decidedById" TEXT NOT NULL,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TieBreakerRuling_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TieBreakerRulingEntry" (
    "id" TEXT NOT NULL,
    "rulingId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,

    CONSTRAINT "TieBreakerRulingEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TieBreakerRuling_competitionId_position_key" ON "TieBreakerRuling"("competitionId", "position");

-- CreateIndex
CREATE INDEX "TieBreakerRuling_competitionId_idx" ON "TieBreakerRuling"("competitionId");

-- CreateIndex
CREATE UNIQUE INDEX "TieBreakerRulingEntry_rulingId_rank_key" ON "TieBreakerRulingEntry"("rulingId", "rank");

-- CreateIndex
CREATE UNIQUE INDEX "TieBreakerRulingEntry_rulingId_teamId_key" ON "TieBreakerRulingEntry"("rulingId", "teamId");

-- AddForeignKey
ALTER TABLE "TieBreakerRuling" ADD CONSTRAINT "TieBreakerRuling_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TieBreakerRuling" ADD CONSTRAINT "TieBreakerRuling_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TieBreakerRulingEntry" ADD CONSTRAINT "TieBreakerRulingEntry_rulingId_fkey" FOREIGN KEY ("rulingId") REFERENCES "TieBreakerRuling"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TieBreakerRulingEntry" ADD CONSTRAINT "TieBreakerRulingEntry_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
