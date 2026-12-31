import { Injectable, NotFoundException } from '@nestjs/common';
import { MatchEventType } from '@prisma/client';
import PDFDocument from 'pdfkit';
import { PrismaService } from '../database/prisma.service';
import { ApprovedMatchInput, calculateStandings } from '../standings/standings.rules';

type PdfTableRow = string[];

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
        standings: calculateStandings(
          competition.teams,
          approvedMatches,
          competition.tieBreakerRulings.map((ruling) => ({
            position: ruling.position,
            teamIds: ruling.entries.map(({ teamId }) => teamId)
          }))
        ).map(({ teamNumber, ...row }) => row)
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

  async discipline(tournamentId?: string, publishedOnly = false) {
    const tournament = await this.prisma.tournament.findFirst({
      where: tournamentId ? { id: tournamentId } : undefined,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        seasonLabel: true,
        competitions: {
          orderBy: { code: 'asc' },
          select: {
            id: true,
            code: true,
            name: true,
            teams: { orderBy: { name: 'asc' }, select: { id: true, name: true, suburbName: true } },
            fixtures: {
              where: publishedOnly ? { isPublished: true, result: { status: 'APPROVED' } } : undefined,
              orderBy: { matchNumber: 'asc' },
              select: {
                id: true,
                matchNumber: true,
                matchDate: true,
                status: true,
                isPublished: true,
                homeTeam: { select: { name: true } },
                awayTeam: { select: { name: true } },
                result: { select: { status: true } },
                events: {
                  where: { type: { in: [MatchEventType.YELLOW_CARD, MatchEventType.RED_CARD] } },
                  orderBy: [{ period: 'asc' }, { minute: 'asc' }, { addedTime: 'asc' }, { createdAt: 'asc' }],
                  select: {
                    id: true,
                    teamId: true,
                    type: true,
                    period: true,
                    minute: true,
                    addedTime: true,
                    notes: true,
                    createdAt: true,
                    player: { select: { id: true, fullName: true } }
                  }
                },
                playerStats: {
                  where: { OR: [{ yellowCards: { gt: 0 } }, { redCards: { gt: 0 } }] },
                  select: {
                    playerId: true,
                    teamId: true,
                    yellowCards: true,
                    redCards: true,
                    updatedAt: true,
                    player: { select: { id: true, fullName: true } }
                  }
                }
              }
            }
          }
        }
      }
    });
    if (!tournament) throw new NotFoundException('Tournament not found');

    return {
      tournament: { id: tournament.id, name: tournament.name, seasonLabel: tournament.seasonLabel },
      divisions: tournament.competitions.map((competition) => {
        const fixtureDetails = (fixture: (typeof competition.fixtures)[number]) => ({
          id: fixture.id,
          matchNumber: fixture.matchNumber,
          matchDate: fixture.matchDate,
          status: fixture.status,
          isPublished: fixture.isPublished,
          resultStatus: fixture.result?.status ?? null,
          homeTeam: fixture.homeTeam.name,
          awayTeam: fixture.awayTeam.name
        });
        const eventCards = competition.fixtures.flatMap((fixture) => fixture.events.map((event) => ({
          ...event,
          fixture: fixtureDetails(fixture)
        })));
        const statisticCards = competition.fixtures.flatMap((fixture) => fixture.playerStats.flatMap((stat) => {
          const fixtureInfo = fixtureDetails(fixture);
          const recordedYellowCards = eventCards.filter((event) => event.fixture.id === fixture.id && event.player?.id === stat.playerId && event.type === MatchEventType.YELLOW_CARD).length;
          const recordedRedCards = eventCards.filter((event) => event.fixture.id === fixture.id && event.player?.id === stat.playerId && event.type === MatchEventType.RED_CARD).length;
          const syntheticCards = [
            ...Array.from({ length: Math.max(0, stat.yellowCards - recordedYellowCards) }, (_, index) => ({ type: MatchEventType.YELLOW_CARD, index })),
            ...Array.from({ length: Math.max(0, stat.redCards - recordedRedCards) }, (_, index) => ({ type: MatchEventType.RED_CARD, index }))
          ];
          return syntheticCards.map((card) => ({
            id: `stat-${fixture.id}-${stat.playerId}-${card.type}-${card.index}`,
            teamId: stat.teamId,
            type: card.type,
            period: null,
            minute: null,
            addedTime: null,
            notes: 'Recorded in match statistics',
            createdAt: stat.updatedAt,
            player: stat.player,
            fixture: fixtureInfo
          }));
        }));
        const events = [...eventCards, ...statisticCards];

        return {
          id: competition.id,
          code: competition.code,
          name: competition.name,
          teams: competition.teams.map((team) => {
            const teamEvents = events.filter((event) => event.teamId === team.id);
            const players = new Map<string, {
              id: string;
              fullName: string;
              yellowCards: number;
              redCards: number;
              events: typeof teamEvents;
            }>();
            teamEvents.forEach((event) => {
              const playerId = event.player?.id ?? `unknown-${event.id}`;
              const player = players.get(playerId) ?? { id: event.player?.id ?? '', fullName: event.player?.fullName ?? 'Unknown player', yellowCards: 0, redCards: 0, events: [] };
              if (event.type === MatchEventType.YELLOW_CARD) player.yellowCards += 1;
              if (event.type === MatchEventType.RED_CARD) player.redCards += 1;
              player.events.push(event);
              players.set(playerId, player);
            });
            return {
              ...team,
              yellowCards: teamEvents.filter((event) => event.type === MatchEventType.YELLOW_CARD).length,
              redCards: teamEvents.filter((event) => event.type === MatchEventType.RED_CARD).length,
              players: Array.from(players.values()).sort((left, right) => left.fullName.localeCompare(right.fullName))
            };
          })
        };
      })
    };
  }

  toCsv(headers: string[], rows: Array<Record<string, unknown>>): string {
    const escape = (value: unknown): string => {
      const text = value === null || value === undefined ? '' : String(value);
      return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
    };
    return [headers.join(','), ...rows.map((row) => headers.map((header) => escape(row[header])).join(','))].join('\r\n');
  }

  async fixturesPdf(tournamentId?: string): Promise<Buffer> {
    const [title, rows] = await Promise.all([this.tournamentTitle(tournamentId), this.fixtures(tournamentId)]);
    return this.createPdf(
      `${title} · Fixtures`,
      'Official fixture schedule',
      ['Division', 'Match', 'Date', 'Kick-off', 'Venue', 'Status', 'Home team', 'Away team'],
      rows.map((row) => [
        row.competition,
        String(row.matchNumber),
        this.formatDate(row.matchDate),
        row.kickOffTime || 'TBA',
        row.venue || 'TBA',
        row.status.replaceAll('_', ' '),
        row.homeTeam,
        row.awayTeam
      ]),
      [1.1, 0.45, 0.85, 0.7, 1.1, 0.9, 1.4, 1.4]
    );
  }

  async resultsPdf(tournamentId?: string): Promise<Buffer> {
    const [title, rows] = await Promise.all([this.tournamentTitle(tournamentId), this.results(tournamentId)]);
    return this.createPdf(
      `${title} · Results`,
      'Match results and approval status',
      ['Division', 'Match', 'Home team', 'Score', 'Away team', 'Status', 'Referee'],
      rows.map((row) => [
        row.competition,
        String(row.matchNumber),
        row.homeTeam,
        row.homeGoals === null || row.awayGoals === null ? '—' : `${row.homeGoals} – ${row.awayGoals}`,
        row.awayTeam,
        String(row.resultStatus).replaceAll('_', ' '),
        row.referee || 'Not recorded'
      ]),
      [1.1, 0.45, 1.65, 0.7, 1.65, 0.9, 1.45]
    );
  }

  async standingsPdf(tournamentId?: string): Promise<Buffer> {
    const [title, reports] = await Promise.all([this.tournamentTitle(tournamentId), this.standings(tournamentId)]);
    const rows = reports.flatMap((report) => report.standings.map((standing) => [
      report.competition,
      String(standing.rank),
      standing.teamName,
      String(standing.played),
      String(standing.wins),
      String(standing.draws),
      String(standing.losses),
      String(standing.goalsFor),
      String(standing.goalsAgainst),
      standing.goalDifference > 0 ? `+${standing.goalDifference}` : String(standing.goalDifference),
      String(standing.points)
    ]));
    return this.createPdf(
      `${title} · League tables`,
      'Official standings calculated from approved results',
      ['Division', 'Pos', 'Team', 'P', 'W', 'D', 'L', 'GF', 'GA', 'GD', 'Pts'],
      rows,
      [0.9, 0.45, 2.3, 0.45, 0.45, 0.45, 0.45, 0.55, 0.55, 0.6, 0.65]
    );
  }

  private async tournamentTitle(tournamentId?: string): Promise<string> {
    const tournament = await this.prisma.tournament.findFirst({
      where: tournamentId ? { id: tournamentId } : undefined,
      orderBy: { createdAt: 'desc' },
      select: { name: true, seasonLabel: true }
    });
    if (!tournament) throw new NotFoundException('Tournament not found');
    return tournament.seasonLabel ? `${tournament.name} · ${tournament.seasonLabel}` : tournament.name;
  }

  private formatDate(value: Date | null): string {
    if (!value) return 'TBA';
    return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(value);
  }

  private createPdf(title: string, subtitle: string, headers: string[], rows: PdfTableRow[], columnWeights: number[]): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const document = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36, bufferPages: true });
      const chunks: Buffer[] = [];
      const pageWidth = document.page.width - document.page.margins.left - document.page.margins.right;
      const pageBottom = document.page.height - document.page.margins.bottom;
      const rowHeight = 24;
      const totalWeight = columnWeights.reduce((sum, weight) => sum + weight, 0);
      const columnWidths = columnWeights.map((weight) => pageWidth * weight / totalWeight);
      let cursorY = 0;

      document.on('data', (chunk: Buffer) => chunks.push(chunk));
      document.on('error', reject);
      document.on('end', () => resolve(Buffer.concat(chunks)));

      const drawTitle = (): void => {
        document.fillColor('#07352c').font('Helvetica-Bold').fontSize(20).text(title, document.page.margins.left, document.page.margins.top);
        cursorY = document.page.margins.top + 30;
        document.fillColor('#64748b').font('Helvetica').fontSize(9).text(subtitle, document.page.margins.left, cursorY);
        cursorY += 24;
      };

      const drawTableHeader = (): void => {
        document.save().fillColor('#07352c').roundedRect(document.page.margins.left, cursorY, pageWidth, rowHeight, 4).fill().restore();
        let cursorX = document.page.margins.left;
        headers.forEach((header, index) => {
          document.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8).text(header, cursorX + 5, cursorY + 8, { width: columnWidths[index]! - 10, height: rowHeight - 8, ellipsis: true });
          cursorX += columnWidths[index]!;
        });
        cursorY += rowHeight;
      };

      const drawPageHeader = (): void => {
        drawTitle();
        drawTableHeader();
      };

      drawPageHeader();
      rows.forEach((row, rowIndex) => {
        if (cursorY + rowHeight > pageBottom) {
          document.addPage();
          drawPageHeader();
        }
        if (rowIndex % 2 === 0) {
          document.save().fillColor('#f8fafc').rect(document.page.margins.left, cursorY, pageWidth, rowHeight).fill().restore();
        }
        let cursorX = document.page.margins.left;
        row.forEach((value, index) => {
          document.fillColor('#0f172a').font('Helvetica').fontSize(8).text(value || '—', cursorX + 5, cursorY + 8, { width: columnWidths[index]! - 10, height: rowHeight - 8, ellipsis: true });
          cursorX += columnWidths[index]!;
        });
        cursorY += rowHeight;
      });

      document.fillColor('#94a3b8').font('Helvetica').fontSize(8).text(`Generated ${new Date().toISOString().slice(0, 10)}`, document.page.margins.left, pageBottom + 10);
      document.end();
    });
  }

  private async loadTournament(tournamentId?: string) {
    const tournament = await this.prisma.tournament.findFirst({
      where: tournamentId ? { id: tournamentId } : undefined,
      orderBy: { createdAt: 'desc' },
      include: {
        competitions: {
          include: {
            teams: true,
            fixtures: { include: { homeTeam: true, awayTeam: true, result: true }, orderBy: { matchNumber: 'asc' } },
            tieBreakerRulings: { include: { entries: { orderBy: { rank: 'asc' } } } }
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
