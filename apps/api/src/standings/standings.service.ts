import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { ApprovedMatchInput, calculateStandings } from './standings.rules';

@Injectable()
export class StandingsService {
  constructor(private readonly prisma: PrismaService) {}

  async findByCompetition(competitionId: string) {
    const competition = await this.prisma.competition.findUnique({
      where: { id: competitionId },
      include: {
        teams: { orderBy: [{ teamNumber: 'asc' }, { name: 'asc' }] },
        fixtures: { include: { result: true }, orderBy: { matchNumber: 'asc' } }
      }
    });

    if (!competition) {
      throw new NotFoundException('Competition not found');
    }

    const approvedMatches: ApprovedMatchInput[] = competition.fixtures.flatMap((fixture) => {
      const result = fixture.result;
      if (result?.status !== 'APPROVED' || result.homeGoals === null || result.awayGoals === null) return [];
      return [{
        homeTeamId: fixture.homeTeamId,
        awayTeamId: fixture.awayTeamId,
        homeGoals: result.homeGoals,
        awayGoals: result.awayGoals
      }];
    });

    return {
      competitionId: competition.id,
      competitionCode: competition.code,
      competitionName: competition.name,
      approvedResultCount: approvedMatches.length,
      standings: calculateStandings(competition.teams, approvedMatches)
    };
  }
}
