import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { systemRoles } from '../auth/roles.constants';
import { PrismaService } from '../database/prisma.service';
import { CorrectPlayerStatsDto } from './dto/correct-player-stats.dto';
import { MatchStatEntryDto } from './dto/match-stat-entry.dto';
import { SavePlayerStatsDto } from './dto/save-player-stats.dto';
import { calculateAutomaticMinutes, MATCH_TOTAL_MINUTES, toMatchMinute } from '../match-events/match-minutes.rules';

const scoringEvents = new Set(['GOAL', 'PENALTY_SCORED']);

@Injectable()
export class PlayerStatisticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getForResult(resultId: string) {
    const result = await this.prisma.matchResult.findUnique({
      where: { id: resultId },
      include: { fixture: { select: { phase: true } } }
    });
    if (!result) {
      throw new NotFoundException('Result not found');
    }
    if (result.status !== 'APPROVED') {
      await this.ensureLineupStats(result.fixtureId);
    }
    if (result.fixture.phase === 'FULL_TIME' && result.status !== 'APPROVED') {
      await this.recalculateAutomaticMinutes(result.fixtureId);
    }
    return this.prisma.playerMatchStat.findMany({
      where: { fixture: { result: { id: resultId } } },
      include: { player: true, team: true },
      orderBy: { createdAt: 'asc' }
    }).then(async (stats) => ({
      resultId,
      stats,
      motm: await this.prisma.motmAward.findUnique({
        where: { fixtureId: result.fixtureId },
        include: {
          player: true,
          history: { include: { performedBy: { select: { username: true, fullName: true } } }, orderBy: { performedAt: 'asc' } }
        }
      })
    }));
  }

  async saveForResult(resultId: string, dto: SavePlayerStatsDto, userId: string) {
    const result = await this.loadResult(resultId);
    if (!['NOT_SUBMITTED', 'REJECTED'].includes(result.status)) {
      throw new ConflictException('Player statistics can only be saved for a new or rejected result');
    }
    if (result.fixture.phase !== 'FULL_TIME') {
      throw new ConflictException('Player statistics can only be saved after the match reaches full-time');
    }
    const prepared = await this.prepareEntries(result, dto);
    await this.replaceStats(result, prepared.entries, prepared.motmPlayerId, userId, 'SAVED');
    return this.getForResult(resultId);
  }

  async correctForResult(resultId: string, dto: CorrectPlayerStatsDto, userId: string, userRoles: string[] = []) {
    const result = await this.loadResult(resultId);
    if (result.status !== 'APPROVED') {
      throw new ConflictException('Only approved results can use the player-statistics correction workflow');
    }
    const reason = dto.reason.trim();
    if (reason.length < 2) {
      throw new BadRequestException('A statistics correction reason must contain at least 2 characters');
    }
    const isSuperAdmin = userRoles.includes(systemRoles.superAdmin);
    const prepared = await this.prepareCorrectionEntries(result, dto, isSuperAdmin);
    await this.replaceStats(result, prepared.entries, prepared.motmPlayerId, userId, 'CORRECTED', reason);
    return this.getForResult(resultId);
  }

  async ensureComplete(resultId: string, homeGoals: number | null, awayGoals: number | null): Promise<void> {
    if (homeGoals === null || awayGoals === null) {
      throw new BadRequestException('Home goals and away goals are required before player statistics can be submitted');
    }
    const result = await this.loadResult(resultId);
    const [lineups, unassignedEvents] = await Promise.all([
      this.prisma.matchLineup.findMany({
        where: { fixtureId: result.fixtureId },
        select: { teamId: true, role: true, isGoalkeeper: true }
      }),
      this.prisma.matchEvent.findMany({
        where: {
          fixtureId: result.fixtureId,
          OR: [
            { playerId: null },
            { AND: [{ unlistedRelatedPlayerName: { not: null } }, { relatedPlayerId: null }] }
          ]
        },
        select: { id: true, type: true, unlistedPlayerName: true, unlistedRelatedPlayerName: true }
      })
    ]);
    for (const [label, teamId] of [[result.fixture.homeTeam.name, result.fixture.homeTeamId], [result.fixture.awayTeam.name, result.fixture.awayTeamId]] as const) {
      const teamLineups = lineups.filter((lineup) => lineup.teamId === teamId);
      const starterCount = teamLineups.filter((lineup) => lineup.role === 'STARTER').length;
      const gkCount = teamLineups.filter((lineup) => lineup.role === 'STARTER' && lineup.isGoalkeeper).length;
      if (starterCount > 11 || gkCount > 1) {
        throw new BadRequestException(`${label} lineup exceeds the maximum allowed starters or starting goalkeepers.`);
      }
    }
    if (unassignedEvents.length > 0) {
      throw new BadRequestException(`${unassignedEvents.length} match event${unassignedEvents.length === 1 ? ' is' : 's are'} still linked to a typed player name. Assign the player${unassignedEvents.length === 1 ? '' : 's'} in Live matchday or use admin override with a reason.`);
    }
    await this.ensureLineupStats(result.fixtureId);
    if (result.fixture.phase === 'FULL_TIME' && result.status !== 'APPROVED') {
      await this.recalculateAutomaticMinutes(result.fixtureId);
    }
    const stats = await this.prisma.playerMatchStat.findMany({ where: { fixtureId: result.fixtureId } });
    const motm = await this.prisma.motmAward.findUnique({ where: { fixtureId: result.fixtureId } });
    if (stats.length === 0) {
      throw new BadRequestException('Player statistics are required before submission');
    }
    this.ensureGoalsMatch(result.fixture.homeTeamId, result.fixture.awayTeamId, stats, homeGoals, awayGoals);
    if (motm) {
      const motmStat = stats.find((stat) => stat.playerId === motm.playerId);
      if (!motmStat?.appeared) {
        throw new BadRequestException('The Man of the Match must be a participating player');
      }
    }
  }

  async confirmMotm(transaction: Prisma.TransactionClient, fixtureId: string, userId: string, _allowMissing = true): Promise<void> {
    const motm = await transaction.motmAward.findUnique({ where: { fixtureId } });
    if (!motm) {
      return;
    }
    if (motm.status === 'CONFIRMED') {
      return;
    }
    const confirmedAt = new Date();
    await transaction.motmAward.update({
      where: { id: motm.id },
      data: { status: 'CONFIRMED', confirmedById: userId, confirmedAt }
    });
    await transaction.motmHistory.create({
      data: {
        motmAwardId: motm.id,
        action: 'CONFIRMED',
        previousData: { status: motm.status, playerId: motm.playerId },
        newData: { status: 'CONFIRMED', playerId: motm.playerId },
        performedById: userId
      }
    });
  }

  async rebuildLiveStats(transaction: Prisma.TransactionClient, fixtureId: string): Promise<void> {
    const [lineups, events, existingStats] = await Promise.all([
      transaction.matchLineup.findMany({ where: { fixtureId }, select: { playerId: true, teamId: true, role: true } }),
      transaction.matchEvent.findMany({ where: { fixtureId }, select: { teamId: true, playerId: true, relatedPlayerId: true, type: true } }),
      transaction.playerMatchStat.findMany({ where: { fixtureId }, select: { id: true, playerId: true, teamId: true, appeared: true } })
    ]);
    type DerivedStats = { teamId: string; appeared: boolean; goals: number; assists: number; yellowCards: number; redCards: number; saves: number };
    const derived = new Map<string, DerivedStats>();
    const lineupByPlayer = new Map(lineups.map((lineup) => [lineup.playerId, lineup]));
    const ensurePlayer = (playerId: string, teamId: string): DerivedStats => {
      const current = derived.get(playerId);
      if (current) return current;
      const lineup = lineupByPlayer.get(playerId);
      const next: DerivedStats = { teamId: lineup?.teamId ?? teamId, appeared: lineup?.role === 'STARTER', goals: 0, assists: 0, yellowCards: 0, redCards: 0, saves: 0 };
      derived.set(playerId, next);
      return next;
    };

    lineups.forEach((lineup) => ensurePlayer(lineup.playerId, lineup.teamId));
    events.forEach((event) => {
      if (event.playerId) {
        const player = ensurePlayer(event.playerId, event.teamId);
        player.appeared = true;
        if (scoringEvents.has(event.type)) player.goals += 1;
        if (event.type === 'GOALKEEPER_SAVE') player.saves += 1;
        if (event.type === 'YELLOW_CARD') player.yellowCards += 1;
        if (event.type === 'RED_CARD') player.redCards += 1;
      }
      if (event.type === 'GOAL' && event.relatedPlayerId) {
        const assister = ensurePlayer(event.relatedPlayerId, event.teamId);
        assister.appeared = true;
        assister.assists += 1;
      }
    });
    existingStats.forEach((stat) => {
      if (!derived.has(stat.playerId)) {
        derived.set(stat.playerId, { teamId: stat.teamId, appeared: stat.appeared, goals: 0, assists: 0, yellowCards: 0, redCards: 0, saves: 0 });
      }
    });

    const existingByPlayer = new Map(existingStats.map((stat) => [stat.playerId, stat]));
    const toCreate: Prisma.PlayerMatchStatCreateManyInput[] = [];
    const toUpdate: Prisma.Sql[] = [];
    for (const [playerId, stats] of derived) {
      const existing = existingByPlayer.get(playerId);
      if (existing) {
        toUpdate.push(
          Prisma.sql`(${existing.id}::text, ${stats.teamId}::text, ${stats.appeared}::boolean, ${stats.goals}::integer, ${stats.assists}::integer, ${stats.yellowCards}::integer, ${stats.redCards}::integer, ${stats.saves}::integer)`
        );
      } else {
        toCreate.push({
          fixtureId,
          playerId,
          teamId: stats.teamId,
          appeared: stats.appeared,
          goals: stats.goals,
          assists: stats.assists,
          yellowCards: stats.yellowCards,
          redCards: stats.redCards,
          saves: stats.saves
        });
      }
    }
    if (toCreate.length > 0) {
      await transaction.playerMatchStat.createMany({ data: toCreate, skipDuplicates: true });
    }
    if (toUpdate.length > 0) {
      await transaction.$executeRaw(Prisma.sql`
        UPDATE "PlayerMatchStat" AS s
        SET "teamId" = v."teamId",
            "appeared" = v."appeared",
            "goals" = v."goals",
            "assists" = v."assists",
            "yellowCards" = v."yellowCards",
            "redCards" = v."redCards",
            "saves" = v."saves",
            "updatedAt" = NOW()
        FROM (VALUES ${Prisma.join(toUpdate)}) AS v("id", "teamId", "appeared", "goals", "assists", "yellowCards", "redCards", "saves")
        WHERE s."id" = v."id"
      `);
    }
  }

  async recalculateAutomaticMinutes(fixtureId: string): Promise<void> {
    await this.prisma.$transaction(
      (transaction) => this.rebuildAutomaticMinutes(transaction, fixtureId, MATCH_TOTAL_MINUTES),
      { maxWait: 10000, timeout: 20000 }
    );
  }

  async rebuildAutomaticMinutes(
    transaction: Prisma.TransactionClient,
    fixtureId: string,
    finalMinute?: number
  ): Promise<void> {
    const [lineups, events] = await Promise.all([
      transaction.matchLineup.findMany({ where: { fixtureId }, select: { playerId: true, teamId: true, role: true } }),
      transaction.matchEvent.findMany({
        where: { fixtureId },
        select: { type: true, playerId: true, relatedPlayerId: true, period: true, minute: true, addedTime: true, createdAt: true },
        orderBy: { createdAt: 'asc' }
      })
    ]);
    if (lineups.length === 0) return;
    const automaticMinutes = calculateAutomaticMinutes(lineups, events, finalMinute ?? this.latestMatchMinute(events));
    const participatingPlayerIds = new Set(
      events.flatMap((event) => [event.playerId, event.relatedPlayerId].filter((playerId): playerId is string => Boolean(playerId)))
    );
    await transaction.playerMatchStat.createMany({
      data: lineups.map((lineup) => ({
        fixtureId,
        playerId: lineup.playerId,
        teamId: lineup.teamId,
        appeared: lineup.role === 'STARTER' || participatingPlayerIds.has(lineup.playerId),
        minutesPlayed: automaticMinutes.get(lineup.playerId) ?? 0
      })),
      skipDuplicates: true
    });
    const stats = await transaction.playerMatchStat.findMany({ where: { fixtureId }, select: { id: true, playerId: true } });
    if (stats.length === 0) return;
    const values = stats.map((stat) => {
      const minutesPlayed = automaticMinutes.get(stat.playerId) ?? 0;
      const appeared = participatingPlayerIds.has(stat.playerId) || minutesPlayed !== 0;
      return Prisma.sql`(${stat.id}::text, ${appeared}::boolean, ${minutesPlayed}::integer)`;
    });
    await transaction.$executeRaw(Prisma.sql`
      UPDATE "PlayerMatchStat" AS s
      SET "appeared" = v."appeared",
          "minutesPlayed" = v."minutesPlayed",
          "updatedAt" = NOW()
      FROM (VALUES ${Prisma.join(values)}) AS v("id", "appeared", "minutesPlayed")
      WHERE s."id" = v."id"
    `);
  }

  private async ensureLineupStats(fixtureId: string): Promise<void> {
    const lineups = await this.prisma.matchLineup.findMany({ where: { fixtureId }, select: { playerId: true, teamId: true, role: true } });
    if (lineups.length === 0) return;
    await this.prisma.playerMatchStat.createMany({
      data: lineups.map((lineup) => ({
        fixtureId,
        playerId: lineup.playerId,
        teamId: lineup.teamId,
        appeared: lineup.role === 'STARTER'
      })),
      skipDuplicates: true
    });
  }

  private latestMatchMinute(events: Array<{ period: 'FIRST_HALF' | 'SECOND_HALF'; minute: number; addedTime: number | null }>): number {
    return events.reduce(
      (latestMinute, event) => Math.max(latestMinute, toMatchMinute(event.period, event.minute, event.addedTime ?? 0)),
      0
    );
  }

  async competitionStatistics(competitionId: string, publishedOnly = false) {
    const competition = await this.prisma.competition.findUnique({ where: { id: competitionId } });
    if (!competition) {
      throw new NotFoundException('Competition not found');
    }
    const stats = await this.prisma.playerMatchStat.findMany({
      where: { fixture: { competitionId, isPublished: publishedOnly ? true : undefined, result: { status: 'APPROVED' } } },
      include: {
        player: true,
        fixture: { include: { motmAward: true } }
      }
    });
    const grouped = new Map<string, {
      player: typeof stats[number]['player'];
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
    for (const stat of stats) {
      const current = grouped.get(stat.playerId) ?? {
        player: stat.player,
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
      current.motmCount += stat.fixture.motmAward?.playerId === stat.playerId && stat.fixture.motmAward.status === 'CONFIRMED' ? 1 : 0;
      grouped.set(stat.playerId, current);
    }
    return [...grouped.entries()]
      .map(([playerId, values]) => ({ playerId, ...values }))
      .sort((left, right) => right.goals - left.goals || right.motmCount - left.motmCount || left.player.fullName.localeCompare(right.player.fullName));
  }

  private async replaceStats(
    result: Awaited<ReturnType<PlayerStatisticsService['loadResult']>>,
    entries: Array<MatchStatEntryDto & { teamId: string }>,
    motmPlayerId: string | undefined,
    userId: string,
    action: 'SAVED' | 'CORRECTED',
    reason?: string
  ): Promise<void> {
    await this.prisma.$transaction(async (transaction) => {
      const existingMotm = await transaction.motmAward.findUnique({ where: { fixtureId: result.fixtureId } });
      await transaction.playerMatchStat.deleteMany({ where: { fixtureId: result.fixtureId } });
      if (entries.length > 0) {
        await transaction.playerMatchStat.createMany({
          data: entries.map((entry) => ({
            fixtureId: result.fixtureId,
            playerId: entry.playerId,
            teamId: entry.teamId,
            appeared: entry.appeared,
            minutesPlayed: entry.minutesPlayed,
            goals: entry.goals,
            assists: entry.assists,
            yellowCards: entry.yellowCards,
            redCards: entry.redCards,
            saves: entry.saves,
            goalsConceded: entry.goalsConceded,
            cleanSheet: entry.cleanSheet
          }))
        });
      }
      if (motmPlayerId) {
        const motm = await transaction.motmAward.upsert({
          where: { fixtureId: result.fixtureId },
          create: {
            fixtureId: result.fixtureId,
            playerId: motmPlayerId,
            status: action === 'CORRECTED' ? 'CONFIRMED' : 'SELECTED',
            selectedById: userId,
            confirmedById: action === 'CORRECTED' ? userId : null,
            confirmedAt: action === 'CORRECTED' ? new Date() : null
          },
          update: {
            playerId: motmPlayerId,
            status: action === 'CORRECTED' ? 'CONFIRMED' : 'SELECTED',
            selectedById: userId,
            confirmedById: action === 'CORRECTED' ? userId : null,
            confirmedAt: action === 'CORRECTED' ? new Date() : null
          }
        });
        await transaction.motmHistory.create({
          data: {
            motmAwardId: motm.id,
            action,
            previousData: existingMotm ? { playerId: existingMotm.playerId, status: existingMotm.status } : undefined,
            newData: { playerId: motmPlayerId, status: motm.status },
            reason,
            performedById: userId
          }
        });
      } else if (existingMotm) {
        await transaction.motmAward.delete({ where: { id: existingMotm.id } });
      }
      await transaction.auditLog.create({
        data: {
          userId,
          action: action === 'CORRECTED' ? 'PLAYER_STATS_CORRECTED' : 'PLAYER_STATS_SAVED',
          entityType: 'MATCH_RESULT',
          entityId: result.id,
          reason,
          newValues: { fixtureId: result.fixtureId, playerCount: entries.length, motmPlayerId: motmPlayerId ?? null }
        }
      });
    });
  }

  private async prepareEntries(
    result: Awaited<ReturnType<PlayerStatisticsService['loadResult']>>,
    dto: SavePlayerStatsDto
  ): Promise<{ entries: Array<MatchStatEntryDto & { teamId: string }>; motmPlayerId?: string }> {
    const playerIds = dto.entries.map((entry) => entry.playerId);
    if (new Set(playerIds).size !== playerIds.length) {
      throw new BadRequestException('Each player can appear only once in a match-statistics submission');
    }
    const lineups = await this.prisma.matchLineup.findMany({
      where: { fixtureId: result.fixtureId },
      select: { playerId: true, teamId: true }
    });
    if (lineups.length === 0) {
      throw new BadRequestException('Save the match-day lineup before recording player statistics');
    }
    const lineupByPlayer = new Map(lineups.map((lineup) => [lineup.playerId, lineup]));
    if (playerIds.length !== lineups.length || lineups.some((lineup) => !playerIds.includes(lineup.playerId))) {
      throw new BadRequestException('Submit player statistics for every player saved on the match-day lineup');
    }
    const entries = dto.entries.map((entry) => {
      if (!entry.appeared && (entry.minutesPlayed > 0 || entry.goals > 0 || entry.assists > 0 || entry.saves > 0 || entry.goalsConceded > 0 || entry.cleanSheet)) {
        throw new BadRequestException('A player who did not appear cannot have appearance statistics');
      }
      const lineup = lineupByPlayer.get(entry.playerId);
      if (!lineup) {
        throw new BadRequestException('Every recorded player must be part of the saved match-day lineup');
      }
      return { ...entry, teamId: lineup.teamId };
    });
    const motmPlayerId = dto.motmPlayerId?.trim() || undefined;
    if (motmPlayerId) {
      const motmEntry = entries.find((entry) => entry.playerId === motmPlayerId);
      if (!motmEntry?.appeared) {
        throw new BadRequestException('The Man of the Match must be selected from participating players');
      }
    }
    if (!entries.some((entry) => entry.appeared)) {
      throw new BadRequestException('At least one player must be marked as appearing in the match');
    }
    this.ensureGoalsMatch(
      result.fixture.homeTeamId,
      result.fixture.awayTeamId,
      entries,
      result.homeGoals ?? 0,
      result.awayGoals ?? 0
    );
    return { entries, motmPlayerId };
  }

  private async prepareCorrectionEntries(
    result: Awaited<ReturnType<PlayerStatisticsService['loadResult']>>,
    dto: CorrectPlayerStatsDto,
    isSuperAdmin: boolean
  ): Promise<{ entries: Array<MatchStatEntryDto & { teamId: string }>; motmPlayerId?: string }> {
    const playerIds = dto.entries.map((entry) => entry.playerId);
    if (new Set(playerIds).size !== playerIds.length) {
      throw new BadRequestException('Each player can appear only once in a match-statistics submission');
    }
    const [lineups, existingStats, registrations] = await Promise.all([
      this.prisma.matchLineup.findMany({
        where: { fixtureId: result.fixtureId },
        select: { playerId: true, teamId: true }
      }),
      this.prisma.playerMatchStat.findMany({
        where: { fixtureId: result.fixtureId },
        select: { playerId: true, teamId: true }
      }),
      this.prisma.playerRegistration.findMany({
        where: {
          competitionId: result.fixture.competitionId,
          teamId: { in: [result.fixture.homeTeamId, result.fixture.awayTeamId] },
          playerId: { in: playerIds }
        },
        select: { playerId: true, teamId: true, status: true }
      })
    ]);

    const lineupByPlayer = new Map(lineups.map((lineup) => [lineup.playerId, lineup]));
    const matchesLineupExactly =
      lineups.length > 0 &&
      playerIds.length === lineups.length &&
      lineups.every((lineup) => playerIds.includes(lineup.playerId));

    if (!isSuperAdmin && (!matchesLineupExactly || dto.allowUnmatchedGoals)) {
      throw new ForbiddenException('Only a Super Admin can add or remove match players or override goal totals on approved matches');
    }

    const existingTeamByPlayer = new Map<string, string>();
    for (const stat of existingStats) existingTeamByPlayer.set(stat.playerId, stat.teamId);
    for (const lineup of lineups) existingTeamByPlayer.set(lineup.playerId, lineup.teamId);
    const activeRegistrationByPlayer = new Map(
      registrations
        .filter((registration) => registration.status === 'ACTIVE')
        .map((registration) => [registration.playerId, registration.teamId])
    );

    const entries = dto.entries.map((entry) => {
      if (!entry.appeared && (entry.minutesPlayed > 0 || entry.goals > 0 || entry.assists > 0 || entry.saves > 0 || entry.goalsConceded > 0 || entry.cleanSheet)) {
        throw new BadRequestException('A player who did not appear cannot have appearance statistics');
      }
      if (!isSuperAdmin) {
        const lineup = lineupByPlayer.get(entry.playerId);
        if (!lineup) {
          throw new BadRequestException('Every recorded player must be part of the saved match-day lineup');
        }
        return { ...entry, teamId: lineup.teamId };
      }
      const teamId = activeRegistrationByPlayer.get(entry.playerId) ?? existingTeamByPlayer.get(entry.playerId);
      if (!teamId) {
        throw new BadRequestException('Every added player must be registered to the home or away team of this match');
      }
      return { ...entry, teamId };
    });

    const motmPlayerId = dto.motmPlayerId?.trim() || undefined;
    if (motmPlayerId) {
      const motmEntry = entries.find((entry) => entry.playerId === motmPlayerId);
      if (!motmEntry?.appeared) {
        throw new BadRequestException('The Man of the Match must be selected from participating players');
      }
    }
    if (!isSuperAdmin && !entries.some((entry) => entry.appeared)) {
      throw new BadRequestException('At least one player must be marked as appearing in the match');
    }
    if (!dto.allowUnmatchedGoals) {
      this.ensureGoalsMatch(
        result.fixture.homeTeamId,
        result.fixture.awayTeamId,
        entries,
        result.homeGoals ?? 0,
        result.awayGoals ?? 0
      );
    }
    return { entries, motmPlayerId };
  }

  private ensureGoalsMatch(
    homeTeamId: string,
    awayTeamId: string,
    stats: Array<{ teamId: string; goals: number }>,
    homeGoals: number,
    awayGoals: number
  ): void {
    const homeTotal = stats.filter((stat) => stat.teamId === homeTeamId).reduce((total, stat) => total + stat.goals, 0);
    const awayTotal = stats.filter((stat) => stat.teamId === awayTeamId).reduce((total, stat) => total + stat.goals, 0);
    if (homeTotal !== homeGoals || awayTotal !== awayGoals) {
      throw new BadRequestException('Player goals must add up exactly to the recorded full-time score');
    }
  }

  private async loadResult(resultId: string) {
    const result = await this.prisma.matchResult.findUnique({
      where: { id: resultId },
      include: { fixture: { include: { homeTeam: true, awayTeam: true, competition: true } } }
    });
    if (!result) {
      throw new NotFoundException('Result not found');
    }
    return result;
  }
}
