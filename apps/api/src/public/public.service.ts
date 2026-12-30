import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { ApprovedMatchInput, calculateStandings } from '../standings/standings.rules';
import { PlayerStatisticsService } from '../players/player-statistics.service';

@Injectable()
export class PublicService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly playerStatisticsService: PlayerStatisticsService
  ) {}

  findTournaments() {
    return this.prisma.tournament.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        seasonLabel: true,
        description: true,
        location: true,
        startDate: true,
        endDate: true,
        status: true,
        competitions: {
          select: {
            id: true,
            name: true,
            code: true,
            _count: { select: { teams: true, fixtures: true } }
          },
          orderBy: { code: 'asc' }
        }
      }
    });
  }

  async findTournament(tournamentId: string) {
    const tournament = await this.prisma.tournament.findUnique({
      where: { id: tournamentId },
      include: {
        competitions: {
          include: {
            teams: true,
            fixtures: {
              where: { isPublished: true },
              include: { homeTeam: true, awayTeam: true, result: true },
              orderBy: { matchNumber: 'asc' }
            }
          },
          orderBy: { code: 'asc' }
        }
      }
    });
    if (!tournament) {
      throw new NotFoundException('Tournament not found');
    }

    const competitions = await Promise.all(tournament.competitions.map(async (competition) => {
      const approvedMatches: ApprovedMatchInput[] = competition.fixtures.flatMap((fixture) => {
        const result = fixture.result;
        if (result?.status !== 'APPROVED' || result.homeGoals === null || result.awayGoals === null) return [];
        return {
          homeTeamId: fixture.homeTeamId,
          awayTeamId: fixture.awayTeamId,
          homeGoals: result.homeGoals,
          awayGoals: result.awayGoals
        };
      });
      const standings = calculateStandings(competition.teams, approvedMatches).map(({ teamNumber, ...row }) => row);
      const playerStatistics = await this.playerStatisticsService.competitionStatistics(competition.id, true);
      const awards = await this.prisma.tournamentAward.findMany({
        where: { competitionId: competition.id },
        include: { player: { select: { id: true, fullName: true } } },
        orderBy: { awardType: 'asc' }
      });
      const fixtures = competition.fixtures.map((fixture) => ({
        id: fixture.id,
        matchNumber: fixture.matchNumber,
        matchDate: fixture.matchDate,
        kickOffTime: fixture.kickOffTime,
        venue: fixture.venue,
        status: fixture.status,
        phase: fixture.phase,
        homeTeam: { id: fixture.homeTeam.id, name: fixture.homeTeam.name, suburbName: fixture.homeTeam.suburbName },
        awayTeam: { id: fixture.awayTeam.id, name: fixture.awayTeam.name, suburbName: fixture.awayTeam.suburbName },
        result: fixture.result && (fixture.result.status === 'APPROVED' || fixture.status === 'IN_PROGRESS') ? {
          homeGoals: fixture.result.homeGoals,
          awayGoals: fixture.result.awayGoals,
          referee: fixture.result.referee,
          remarks: fixture.result.remarks
        } : null
      }));
      return {
        id: competition.id,
        name: competition.name,
        code: competition.code,
        teams: competition.teams.map(({ id, name, suburbName }) => ({ id, name, suburbName })),
        fixtures,
        standings,
        playerStatistics,
        awards
      };
    }));

    return {
      id: tournament.id,
      name: tournament.name,
      description: tournament.description,
      location: tournament.location,
      startDate: tournament.startDate,
      endDate: tournament.endDate,
      status: tournament.status,
      competitions
    };
  }

  async findPlayer(playerId: string) {
    const player = await this.prisma.player.findUnique({
      where: { id: playerId },
      select: {
        id: true,
        fullName: true,
        registrations: {
          where: { status: 'ACTIVE' },
          select: { competition: { select: { id: true, name: true, code: true } }, team: { select: { id: true, name: true, suburbName: true } } }
        },
        matchStats: {
          where: { fixture: { isPublished: true, result: { status: 'APPROVED' } } },
          include: { fixture: { include: { competition: true, result: true, motmAward: true } }, team: true }
        },
        motmAwards: {
          where: { status: 'CONFIRMED', fixture: { isPublished: true } },
          select: { id: true, fixture: { select: { id: true, matchNumber: true, competition: { select: { name: true, code: true } } } } }
        },
        tournamentAwards: {
          select: { awardType: true, decisionReason: true, decidedAt: true, competition: { select: { name: true, code: true } } }
        }
      }
    });
    if (!player) {
      throw new NotFoundException('Player not found');
    }

    const competitionStats = new Map<string, {
      competition: { id: string; name: string; code: string };
      appearances: number;
      minutesPlayed: number;
      goals: number;
      assists: number;
      yellowCards: number;
      redCards: number;
      saves: number;
      goalsConceded: number;
      cleanSheets: number;
      motmCount: number;
    }>();
    for (const stat of player.matchStats) {
      const competition = stat.fixture.competition;
      const current = competitionStats.get(competition.id) ?? {
        competition: { id: competition.id, name: competition.name, code: competition.code },
        appearances: 0,
        minutesPlayed: 0,
        goals: 0,
        assists: 0,
        yellowCards: 0,
        redCards: 0,
        saves: 0,
        goalsConceded: 0,
        cleanSheets: 0,
        motmCount: 0
      };
      current.appearances += stat.appeared ? 1 : 0;
      current.minutesPlayed += stat.minutesPlayed;
      current.goals += stat.goals;
      current.assists += stat.assists;
      current.yellowCards += stat.yellowCards;
      current.redCards += stat.redCards;
      current.saves += stat.saves;
      current.goalsConceded += stat.goalsConceded;
      current.cleanSheets += stat.cleanSheet && stat.appeared ? 1 : 0;
      current.motmCount += stat.fixture.motmAward?.playerId === player.id && stat.fixture.motmAward.status === 'CONFIRMED' ? 1 : 0;
      competitionStats.set(competition.id, current);
    }

    return {
      id: player.id,
      fullName: player.fullName,
      registrations: player.registrations,
      statistics: [...competitionStats.values()],
      motmAwards: player.motmAwards,
      awards: player.tournamentAwards
    };
  }

  async liveMatches(tournamentId?: string) {
    const fixtures = await this.prisma.fixture.findMany({
      where: {
        isPublished: true,
        status: 'IN_PROGRESS',
        competition: tournamentId ? { tournamentId } : { tournament: { status: 'ACTIVE' } }
      },
      include: {
        competition: { select: { id: true, name: true, code: true, tournamentId: true } },
        homeTeam: { select: { id: true, name: true, suburbName: true } },
        awayTeam: { select: { id: true, name: true, suburbName: true } },
        result: true,
        events: {
          include: {
            team: { select: { id: true, name: true } },
            player: { select: { id: true, fullName: true } },
            relatedPlayer: { select: { id: true, fullName: true } }
          },
          orderBy: [{ minute: 'asc' }, { createdAt: 'asc' }]
        }
      },
      orderBy: [{ matchDate: 'asc' }, { matchNumber: 'asc' }]
    });
    return fixtures.map((fixture) => ({
      id: fixture.id,
      matchNumber: fixture.matchNumber,
      matchDate: fixture.matchDate,
      kickOffTime: fixture.kickOffTime,
      venue: fixture.venue,
      phase: fixture.phase,
      competition: fixture.competition,
      homeTeam: fixture.homeTeam,
      awayTeam: fixture.awayTeam,
      score: { homeGoals: fixture.result?.homeGoals ?? 0, awayGoals: fixture.result?.awayGoals ?? 0 },
      events: fixture.events.map((event) => ({
        id: event.id,
        type: event.type,
        period: event.period,
        minute: event.minute,
        addedTime: event.addedTime,
        notes: event.notes,
        team: event.team,
        player: event.player,
        relatedPlayer: event.relatedPlayer
      }))
    }));
  }

  async publicFixturesCsv(tournamentId: string): Promise<string> {
    const tournament = await this.findTournament(tournamentId);
    const rows = tournament.competitions.flatMap((competition) => competition.fixtures.map((fixture) => ({
      competition: competition.code,
      matchNumber: fixture.matchNumber,
      matchDate: fixture.matchDate,
      kickOffTime: fixture.kickOffTime,
      venue: fixture.venue,
      homeTeam: fixture.homeTeam.name,
      awayTeam: fixture.awayTeam.name,
      result: fixture.result ? `${fixture.result.homeGoals}-${fixture.result.awayGoals}` : 'Pending'
    })));
    return this.toCsv(['competition', 'matchNumber', 'matchDate', 'kickOffTime', 'venue', 'homeTeam', 'awayTeam', 'result'], rows);
  }

  async publicStandingsCsv(tournamentId: string): Promise<string> {
    const tournament = await this.findTournament(tournamentId);
    const rows = tournament.competitions.flatMap((competition) => competition.standings.map((standing) => ({
      competition: competition.code,
      rank: standing.rank,
      teamName: standing.teamName,
      suburbName: standing.suburbName,
      played: standing.played,
      wins: standing.wins,
      draws: standing.draws,
      losses: standing.losses,
      goalDifference: standing.goalDifference,
      points: standing.points
    })));
    return this.toCsv(['competition', 'rank', 'teamName', 'suburbName', 'played', 'wins', 'draws', 'losses', 'goalDifference', 'points'], rows);
  }

  private toCsv(headers: string[], rows: Array<Record<string, unknown>>): string {
    const escape = (value: unknown): string => {
      const text = value === null || value === undefined ? '' : String(value);
      return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
    };
    return [headers.join(','), ...rows.map((row) => headers.map((header) => escape(row[header])).join(','))].join('\r\n');
  }
}
