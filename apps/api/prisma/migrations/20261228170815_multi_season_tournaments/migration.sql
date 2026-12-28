-- AlterEnum
ALTER TYPE "TournamentStatus" ADD VALUE 'ARCHIVED';

-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN     "seasonLabel" TEXT;
