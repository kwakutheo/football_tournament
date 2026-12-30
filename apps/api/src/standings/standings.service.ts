import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { RecordTieBreakerRulingDto } from './dto/record-tie-breaker-ruling.dto';
import { ApprovedMatchInput, calculateStandings, StandingRow, TieBreakerRulingInput } from './standings.rules';

@Injectable()
export class StandingsService {
  constructor(private readonly prisma: PrismaService) {}

  async findByCompetition(competitionId: string) {
    const competition = await this.loadCompetition(competitionId);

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

    const baseStandings = calculateStandings(competition.teams, approvedMatches);
    const rulings = this.toRulingInputs(competition.tieBreakerRulings);
    const tieGroups = this.unresolvedTies(baseStandings, competition.teams);
    const unresolvedTies = tieGroups.filter((group) => !rulings.some((ruling) => (
      ruling.position === group.position &&
      ruling.teamIds.length === group.teamIds.length &&
      group.teamIds.every((teamId) => ruling.teamIds.includes(teamId))
    )));
    return {
      competitionId: competition.id,
      competitionCode: competition.code,
      competitionName: competition.name,
      approvedResultCount: approvedMatches.length,
      standings: calculateStandings(competition.teams, approvedMatches, rulings),
      tieGroups,
      unresolvedTies,
      tieBreakerRulings: competition.tieBreakerRulings.map((ruling) => ({
        id: ruling.id,
        position: ruling.position,
        reason: ruling.reason,
        decidedAt: ruling.decidedAt,
        decidedBy: ruling.decidedBy,
        teamIds: [...ruling.entries].sort((left, right) => left.rank - right.rank).map(({ teamId }) => teamId),
        teams: [...ruling.entries].sort((left, right) => left.rank - right.rank).map(({ teamId, team, rank }) => ({ id: teamId, name: team.name, rank }))
      }))
    };
  }

  async recordTieBreakerRuling(competitionId: string, dto: RecordTieBreakerRulingDto, userId: string) {
    const competition = await this.loadCompetition(competitionId);
    const approvedMatches = this.approvedMatches(competition.fixtures);
    const baseStandings = calculateStandings(competition.teams, approvedMatches);
    const candidateRows = baseStandings.filter((row) => row.requiresCommitteeDecision && row.rank === dto.position);
    const tiedTeamIds = candidateRows[0]?.tiedTeamIds ?? [];
    const teamIds = dto.teamIds.map((teamId) => teamId.trim());
    const reason = dto.reason.trim();

    if (reason.length < 2) {
      throw new BadRequestException('A committee ruling reason must contain at least 2 characters');
    }
    if (new Set(teamIds).size !== teamIds.length) {
      throw new BadRequestException('A committee ruling cannot contain the same team more than once');
    }
    if (candidateRows.length < 2 || tiedTeamIds.length !== teamIds.length || !tiedTeamIds.every((teamId) => teamIds.includes(teamId))) {
      throw new BadRequestException('The selected teams do not match an unresolved tie in the official table');
    }

    const existing = competition.tieBreakerRulings.find((ruling) => ruling.position === dto.position);
    const oldValues = existing ? {
      position: existing.position,
      reason: existing.reason,
      teamIds: [...existing.entries].sort((left, right) => left.rank - right.rank).map(({ teamId }) => teamId),
      decidedById: existing.decidedById,
      decidedAt: existing.decidedAt
    } : null;
    const newValues = { position: dto.position, reason, teamIds };

    await this.prisma.$transaction(async (transaction) => {
      let rulingId = existing?.id;
      if (existing) {
        await transaction.tieBreakerRuling.update({
          where: { id: existing.id },
          data: { reason, decidedById: userId, decidedAt: new Date() }
        });
        await transaction.tieBreakerRulingEntry.deleteMany({ where: { rulingId: existing.id } });
      } else {
        const ruling = await transaction.tieBreakerRuling.create({
          data: { competitionId, position: dto.position, reason, decidedById: userId }
        });
        rulingId = ruling.id;
      }
      await transaction.tieBreakerRulingEntry.createMany({
        data: teamIds.map((teamId, index) => ({ rulingId: rulingId!, teamId, rank: dto.position + index }))
      });
      await transaction.auditLog.create({
        data: {
          userId,
          action: existing ? 'TIE_BREAKER_RULING_UPDATED' : 'TIE_BREAKER_RULING_RECORDED',
          entityType: 'TIE_BREAKER_RULING',
          entityId: rulingId!,
          reason,
          oldValues: oldValues ? oldValues as Prisma.InputJsonValue : Prisma.JsonNull,
          newValues: newValues as Prisma.InputJsonValue
        }
      });
    });

    return this.findByCompetition(competitionId);
  }

  private async loadCompetition(competitionId: string) {
    const competition = await this.prisma.competition.findUnique({
      where: { id: competitionId },
      include: {
        teams: { orderBy: [{ teamNumber: 'asc' }, { name: 'asc' }] },
        fixtures: { include: { result: true }, orderBy: { matchNumber: 'asc' } },
        tieBreakerRulings: {
          include: {
            decidedBy: { select: { id: true, fullName: true, username: true } },
            entries: { include: { team: { select: { id: true, name: true } }, }, orderBy: { rank: 'asc' } }
          },
          orderBy: { position: 'asc' }
        }
      }
    });
    if (!competition) {
      throw new NotFoundException('Competition not found');
    }
    return competition;
  }

  private approvedMatches(fixtures: Array<{ homeTeamId: string; awayTeamId: string; result: { status: string; homeGoals: number | null; awayGoals: number | null } | null }>): ApprovedMatchInput[] {
    return fixtures.flatMap((fixture) => {
      const result = fixture.result;
      if (result?.status !== 'APPROVED' || result.homeGoals === null || result.awayGoals === null) return [];
      return [{ homeTeamId: fixture.homeTeamId, awayTeamId: fixture.awayTeamId, homeGoals: result.homeGoals, awayGoals: result.awayGoals }];
    });
  }

  private toRulingInputs(rulings: Array<{ position: number; entries: Array<{ teamId: string; rank: number }> }>): TieBreakerRulingInput[] {
    return rulings.map((ruling) => ({
      position: ruling.position,
      teamIds: [...ruling.entries].sort((left, right) => left.rank - right.rank).map(({ teamId }) => teamId)
    }));
  }

  private unresolvedTies(rows: StandingRow[], teams: Array<{ id: string; name: string }>) {
    const teamsById = new Map(teams.map((team) => [team.id, team]));
    return [...new Map(
      rows.filter((row) => row.requiresCommitteeDecision).map((row) => [row.rank, row.tiedTeamIds])
    ).entries()].map(([position, teamIds]) => ({
      position,
      teamIds,
      teams: teamIds.map((teamId) => teamsById.get(teamId)).filter((team): team is { id: string; name: string } => Boolean(team))
    }));
  }
}
