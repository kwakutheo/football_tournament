import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { ApprovedMatchInput, calculateStandings } from '../standings/standings.rules';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async fixtures(tournamentId?: string) {
    const tournament = await this.loadTournament(tournamentId);
    return tournament.competitions.flatMap((competition) => competition.fixtures.map((fixture) => ({
      competition: competition.code,
      competitionName: competition.name,
      matchNumber: fixture.matchNumber,
      matchDate: fixture.matchDate,
      kickOffTime: fixture.kickOffTime,
      venue: fixture.venue,
      status: fixture.status,
      published: fixture.isPublished,
      homeTeam: fixture.homeTeam.name,
      homeSuburb: fixture.homeTeam.suburbName,
      awayTeam: fixture.awayTeam.name,
      awaySuburb: fixture.awayTeam.suburbName
    })));
  }

  async results(tournamentId?: string) {
    const tournament = await this.loadTournament(tournamentId);
    return tournament.competitions.flatMap((competition) => competition.fixtures.filter((fixture) => fixture.result).map((fixture) => ({
      competition: competition.code,
      competitionName: competition.name,
      matchNumber: fixture.matchNumber,
      homeTeam: fixture.homeTeam.name,
      awayTeam: fixture.awayTeam.name,
      homeGoals: fixture.result?.homeGoals,
      awayGoals: fixture.result?.awayGoals,
      referee: fixture.result?.referee,
      resultStatus: fixture.result?.status,
      submittedAt: fixture.result?.submittedAt,
      approvedAt: fixture.result?.approvedAt
    })));
  }

  async standings(tournamentId?: string) {
    const tournament = await this.loadTournament(tournamentId);
    return tournament.competitions.map((competition) => {
      const approvedMatches: ApprovedMatchInput[] = competition.fixtures.flatMap((fixture) => {
        const result = fixture.result;
        if (result?.status !== 'APPROVED' || result.homeGoals === null || result.awayGoals === null) return [];
        return { homeTeamId: fixture.homeTeamId, awayTeamId: fixture.awayTeamId, homeGoals: result.homeGoals, awayGoals: result.awayGoals };
      });
      return {
        competition: competition.code,
        competitionName: competition.name,
        approvedResultCount: approvedMatches.length,
        standings: calculateStandings(competition.teams, approvedMatches).map(({ teamNumber, ...row }) => row)
      };
    });
  }

  async tournamentStatistics(tournamentId?: string) {
    const tournament = await this.loadTournament(tournamentId);
    const results = await this.results(tournamentId);
    return {
      tournament: { id: tournament.id, name: tournament.name },
      competitions: tournament.competitions.map((competition) => ({
        code: competition.code,
        name: competition.name,
        teamCount: competition.teams.length,
        fixtureCount: competition.fixtures.length,
        publishedFixtureCount: competition.fixtures.filter((fixture) => fixture.isPublished).length,
        approvedResultCount: competition.fixtures.filter((fixture) => fixture.result?.status === 'APPROVED').length,
        submittedResultCount: competition.fixtures.filter((fixture) => fixture.result?.status === 'SUBMITTED').length,
        rejectedResultCount: competition.fixtures.filter((fixture) => fixture.result?.status === 'REJECTED').length
      })),
      totalResults: results.length,
      approvedResults: results.filter((result) => result.resultStatus === 'APPROVED').length
    };
  }

  toCsv(headers: string[], rows: Array<Record<string, unknown>>): string {
    const escape = (value: unknown): string => {
      const text = value === null || value === undefined ? '' : String(value);
      return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
    };
    return [headers.join(','), ...rows.map((row) => headers.map((header) => escape(row[header])).join(','))].join('\r\n');
  }

  private async loadTournament(tournamentId?: string) {
    const tournament = await this.prisma.tournament.findFirst({
      where: tournamentId ? { id: tournamentId } : undefined,
      orderBy: { createdAt: 'desc' },
      include: {
        competitions: {
          include: {
            teams: true,
            fixtures: { include: { homeTeam: true, awayTeam: true, result: true }, orderBy: { matchNumber: 'asc' } }
          },
          orderBy: { code: 'asc' }
        }
      }
    });
    if (!tournament) {
      throw new NotFoundException('Tournament not found');
    }
    return tournament;
  }
}
