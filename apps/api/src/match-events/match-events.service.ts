import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { MatchEventType, MatchPeriod, MatchPhase, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { CreateMatchEventDto } from './dto/create-match-event.dto';
import { UpdateMatchEventDto } from './dto/update-match-event.dto';
import { PlayerStatisticsService } from '../players/player-statistics.service';
import { toMatchMinute } from './match-minutes.rules';

const scoringEvents: MatchEventType[] = ['GOAL', 'PENALTY_SCORED'];
const transactionOptions = { maxWait: 10000, timeout: 20000 };

@Injectable()
export class MatchEventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly playerStatisticsService: PlayerStatisticsService
  ) {}

  async findByFixture(fixtureId: string) {
    await this.ensureFixture(fixtureId);
    return this.prisma.matchEvent.findMany({
      where: { fixtureId },
      include: { team: true, player: true, relatedPlayer: true, createdBy: { select: { fullName: true, username: true } } },
      orderBy: [{ period: 'asc' }, { minute: 'asc' }, { addedTime: 'asc' }, { createdAt: 'asc' }]
    });
  }

  async create(fixtureId: string, dto: CreateMatchEventDto, userId: string, idempotencyKey?: string) {
    const normalizedIdempotencyKey = idempotencyKey?.trim() || undefined;
    if (normalizedIdempotencyKey && normalizedIdempotencyKey.length > 120) {
      throw new BadRequestException('The idempotency key is too long');
    }
    if (normalizedIdempotencyKey) {
      const existing = await this.prisma.matchEvent.findUnique({
        where: { idempotencyKey: normalizedIdempotencyKey },
        include: { team: true, player: true, relatedPlayer: true }
      });
      if (existing) {
        if (existing.fixtureId !== fixtureId) throw new ConflictException('This idempotency key was already used for another match event');
        return existing;
      }
    }
    const fixture = await this.loadFixture(fixtureId);
    this.ensureEditable(fixture);
    const period = this.periodForPhase(fixture.phase);
    this.validateEvent(fixture, dto, undefined, period);

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const event = await transaction.matchEvent.create({
          data: {
            fixtureId,
            idempotencyKey: normalizedIdempotencyKey,
            teamId: dto.teamId,
            playerId: dto.playerId,
            relatedPlayerId: dto.relatedPlayerId,
            period,
            type: dto.type,
            minute: dto.minute,
            addedTime: dto.addedTime,
            notes: dto.notes?.trim() || null,
            createdById: userId
          },
          include: { team: true, player: true, relatedPlayer: true }
        });
        await this.updateScore(transaction, fixtureId, fixture.homeTeamId, fixture.awayTeamId);
        await this.rebuildLiveStats(transaction, fixtureId);
        await this.playerStatisticsService.rebuildAutomaticMinutes(
          transaction,
          fixtureId,
          toMatchMinute(event.period, event.minute, event.addedTime ?? 0)
        );
        await transaction.auditLog.create({
          data: {
            userId,
            action: 'MATCH_EVENT_CREATED',
            entityType: 'MATCH_EVENT',
            entityId: event.id,
            newValues: event as unknown as Prisma.InputJsonValue
          }
        });
        return event;
      }, transactionOptions);
    } catch (error) {
      if (normalizedIdempotencyKey && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const existing = await this.prisma.matchEvent.findUnique({
          where: { idempotencyKey: normalizedIdempotencyKey },
          include: { team: true, player: true, relatedPlayer: true }
        });
        if (existing) {
          if (existing.fixtureId !== fixtureId) throw new ConflictException('This idempotency key was already used for another match event');
          return existing;
        }
      }
      throw error;
    }
  }

  async update(eventId: string, dto: UpdateMatchEventDto, userId: string) {
    const existing = await this.prisma.matchEvent.findUnique({
      where: { id: eventId },
      include: { fixture: { include: { lineups: true, result: true, events: true } } }
    });
    if (!existing) {
      throw new NotFoundException('Match event not found');
    }
    this.ensureEditable(existing.fixture);
    this.validateEvent(existing.fixture, dto, eventId, existing.period);

    return this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.matchEvent.update({
        where: { id: eventId },
        data: {
          teamId: dto.teamId,
          playerId: dto.playerId,
          relatedPlayerId: dto.relatedPlayerId,
          type: dto.type,
          minute: dto.minute,
          addedTime: dto.addedTime,
          notes: dto.notes?.trim() || null
        },
        include: { team: true, player: true, relatedPlayer: true }
      });
      await this.updateScore(transaction, existing.fixtureId, existing.fixture.homeTeamId, existing.fixture.awayTeamId);
      await this.rebuildLiveStats(transaction, existing.fixtureId);
      await this.playerStatisticsService.rebuildAutomaticMinutes(
        transaction,
        existing.fixtureId,
        toMatchMinute(updated.period, updated.minute, updated.addedTime ?? 0)
      );
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'MATCH_EVENT_UPDATED',
          entityType: 'MATCH_EVENT',
          entityId: eventId,
          oldValues: this.eventSnapshot(existing),
          newValues: this.eventSnapshot(updated)
        }
      });
      return updated;
    }, transactionOptions);
  }

  async remove(eventId: string, userId: string) {
    const event = await this.prisma.matchEvent.findUnique({ where: { id: eventId }, include: { fixture: { include: { result: true } } } });
    if (!event) {
      throw new NotFoundException('Match event not found');
    }
    this.ensureEditable(event.fixture);
    return this.prisma.$transaction(async (transaction) => {
      await transaction.matchEvent.delete({ where: { id: eventId } });
      await this.updateScore(transaction, event.fixtureId, event.fixture.homeTeamId, event.fixture.awayTeamId);
      await this.rebuildLiveStats(transaction, event.fixtureId);
      await this.playerStatisticsService.rebuildAutomaticMinutes(transaction, event.fixtureId);
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'MATCH_EVENT_DELETED',
          entityType: 'MATCH_EVENT',
          entityId: eventId,
          oldValues: event as unknown as Prisma.InputJsonValue
        }
      });
      return { deleted: true, eventId };
    }, transactionOptions);
  }

  private async updateScore(transaction: Prisma.TransactionClient, fixtureId: string, homeTeamId: string, awayTeamId: string): Promise<void> {
    const events = await transaction.matchEvent.findMany({ where: { fixtureId } });
    const homeGoals = events.filter((event) => event.teamId === homeTeamId && scoringEvents.includes(event.type)).length;
    const awayGoals = events.filter((event) => event.teamId === awayTeamId && scoringEvents.includes(event.type)).length;
    await transaction.matchResult.upsert({
      where: { fixtureId },
      create: { fixtureId, homeGoals, awayGoals },
      update: { homeGoals, awayGoals }
    });
  }

  private async rebuildLiveStats(transaction: Prisma.TransactionClient, fixtureId: string): Promise<void> {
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
        if (scoringEvents.includes(event.type)) player.goals += 1;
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

  private async ensureFixture(fixtureId: string): Promise<void> {
    const fixture = await this.prisma.fixture.findUnique({ where: { id: fixtureId }, select: { id: true } });
    if (!fixture) throw new NotFoundException('Fixture not found');
  }

  private async loadFixture(fixtureId: string) {
    const fixture = await this.prisma.fixture.findUnique({ where: { id: fixtureId }, include: { lineups: true, result: true, events: true } });
    if (!fixture) throw new NotFoundException('Fixture not found');
    return fixture;
  }

  private ensureEditable(fixture: { status: string; phase: MatchPhase; result: { status: string } | null }): void {
    if (fixture.status !== 'IN_PROGRESS' || (fixture.phase !== MatchPhase.FIRST_HALF && fixture.phase !== MatchPhase.SECOND_HALF)) {
      throw new ConflictException('Live events can only be recorded during the first or second half');
    }
    if (fixture.result?.status === 'SUBMITTED' || fixture.result?.status === 'APPROVED') {
      throw new ConflictException('Events cannot be changed after the result is submitted');
    }
  }

  private validateEvent(
    fixture: { homeTeamId: string; awayTeamId: string; lineups: Array<{ teamId: string; playerId: string; role: string; isGoalkeeper: boolean }>; events: Array<{ id: string; teamId: string; playerId: string | null; relatedPlayerId: string | null; period: MatchPeriod; type: MatchEventType; minute: number; addedTime: number | null; createdAt: Date }> },
    dto: CreateMatchEventDto,
    ignoredEventId?: string,
    period: MatchPeriod = MatchPeriod.FIRST_HALF
  ): void {
    const teamIds = new Set([fixture.homeTeamId, fixture.awayTeamId]);
    if (!teamIds.has(dto.teamId)) {
      throw new BadRequestException('The event team must be one of the participating teams');
    }
    if (!dto.playerId) {
      throw new BadRequestException('A player is required for this event');
    }
    if (dto.type === 'SUBSTITUTION' && !dto.relatedPlayerId) {
      throw new BadRequestException('A substitution requires the player coming on and the player leaving');
    }
    if (dto.type === 'SUBSTITUTION') {
      const substitutionsUsed = fixture.events.filter((event) => event.id !== ignoredEventId && event.teamId === dto.teamId && event.type === 'SUBSTITUTION').length;
      if (substitutionsUsed >= 5) {
        throw new BadRequestException('A team is allowed a maximum of five substitutions per match');
      }
    }
    if (dto.type !== 'GOAL' && dto.type !== 'SUBSTITUTION' && dto.relatedPlayerId) {
      throw new BadRequestException('Only goals and substitutions can reference a second player');
    }
    const lineupPlayers = new Map(fixture.lineups.filter((lineup) => lineup.teamId === dto.teamId).map((lineup) => [lineup.playerId, lineup]));
    const primary = lineupPlayers.get(dto.playerId);
    if (!primary || (dto.relatedPlayerId && !lineupPlayers.has(dto.relatedPlayerId))) {
      throw new BadRequestException('Event players must be part of the selected team lineup');
    }
    if (dto.relatedPlayerId === dto.playerId) {
      throw new BadRequestException('An event cannot refer to the same player twice');
    }
    if (dto.type === 'SUBSTITUTION' && primary.role !== 'SUBSTITUTE') {
      throw new BadRequestException('The player coming on must be listed as a substitute');
    }
    const activePlayers = new Set(fixture.lineups.filter((lineup) => lineup.teamId === dto.teamId && lineup.role === 'STARTER').map((lineup) => lineup.playerId));
    fixture.events
      .filter((event) => event.id !== ignoredEventId && event.teamId === dto.teamId && this.eventIsBeforeOrAt(event, period, dto.minute, dto.addedTime))
      .sort((left, right) => this.eventOrder(left) - this.eventOrder(right))
      .forEach((event) => {
        if (event.type === 'SUBSTITUTION' && event.playerId && event.relatedPlayerId) {
          activePlayers.delete(event.relatedPlayerId);
          activePlayers.add(event.playerId);
        }
        if (event.type === 'RED_CARD' && event.playerId) {
          activePlayers.delete(event.playerId);
        }
      });
    if (dto.type === 'SUBSTITUTION') {
      const substitutedOutPlayers = new Set(
        fixture.events
          .filter((event) => event.id !== ignoredEventId && event.teamId === dto.teamId && event.type === 'SUBSTITUTION' && this.eventIsBeforeOrAt(event, period, dto.minute, dto.addedTime))
          .sort((left, right) => this.eventOrder(left) - this.eventOrder(right))
          .flatMap((event) => event.relatedPlayerId ? [event.relatedPlayerId] : [])
      );
      if (substitutedOutPlayers.has(dto.playerId)) {
        throw new BadRequestException('A player who has left the match cannot return unless rolling substitutions are enabled');
      }
      if (activePlayers.has(dto.playerId)) {
        throw new BadRequestException('The player coming on is already on the field');
      }
      if (!dto.relatedPlayerId || !activePlayers.has(dto.relatedPlayerId)) {
        throw new BadRequestException('The player leaving must currently be on the field');
      }
    } else if (!activePlayers.has(dto.playerId)) {
      throw new BadRequestException('Only players currently on the field can receive live events');
    }
    if (dto.type === 'GOAL' && dto.relatedPlayerId && !activePlayers.has(dto.relatedPlayerId)) {
      throw new BadRequestException('The assisting player must currently be on the field');
    }
    if (dto.type === 'GOALKEEPER_SAVE' && !primary.isGoalkeeper) {
      throw new BadRequestException('A goalkeeper save must be credited to a designated goalkeeper');
    }
  }

  private periodForPhase(phase: MatchPhase): MatchPeriod {
    if (phase === MatchPhase.FIRST_HALF) return MatchPeriod.FIRST_HALF;
    if (phase === MatchPhase.SECOND_HALF) return MatchPeriod.SECOND_HALF;
    throw new ConflictException('Live events cannot be recorded during half-time or after full-time');
  }

  private eventIsBeforeOrAt(event: { period: MatchPeriod; minute: number; addedTime: number | null }, period: MatchPeriod, minute: number, addedTime?: number): boolean {
    if (event.period !== period && !(period === MatchPeriod.SECOND_HALF && event.period === MatchPeriod.FIRST_HALF)) return false;
    if (event.period === MatchPeriod.FIRST_HALF && period === MatchPeriod.SECOND_HALF) return true;
    return event.minute < minute || (event.minute === minute && (event.addedTime ?? 0) <= (addedTime ?? 0));
  }

  private eventOrder(event: { period: MatchPeriod; minute: number; addedTime: number | null; createdAt: Date }): number {
    return (event.period === MatchPeriod.SECOND_HALF ? 1_000_000_000_000_000 : 0) + event.minute * 1_000_000_000_000 + (event.addedTime ?? 0) * 1_000_000_000 + event.createdAt.getTime();
  }

  private eventSnapshot(event: { id: string; fixtureId: string; teamId: string; playerId: string | null; relatedPlayerId: string | null; period: MatchPeriod; type: MatchEventType; minute: number; addedTime: number | null; notes: string | null }): Prisma.InputJsonObject {
    return {
      id: event.id,
      fixtureId: event.fixtureId,
      teamId: event.teamId,
      playerId: event.playerId,
      relatedPlayerId: event.relatedPlayerId,
      period: event.period,
      type: event.type,
      minute: event.minute,
      addedTime: event.addedTime,
      notes: event.notes
    };
  }
}
