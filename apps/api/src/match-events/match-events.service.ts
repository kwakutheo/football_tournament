import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { MatchEventType, MatchPeriod, MatchPhase, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { CreateMatchEventDto } from './dto/create-match-event.dto';
import { UpdateMatchEventDto } from './dto/update-match-event.dto';

const scoringEvents: MatchEventType[] = ['GOAL', 'PENALTY_SCORED'];

@Injectable()
export class MatchEventsService {
  constructor(private readonly prisma: PrismaService) {}

  async findByFixture(fixtureId: string) {
    await this.ensureFixture(fixtureId);
    return this.prisma.matchEvent.findMany({
      where: { fixtureId },
      include: { team: true, player: true, relatedPlayer: true, createdBy: { select: { fullName: true, username: true } } },
      orderBy: [{ minute: 'asc' }, { createdAt: 'asc' }]
    });
  }

  async create(fixtureId: string, dto: CreateMatchEventDto, userId: string) {
    const fixture = await this.loadFixture(fixtureId);
    this.ensureEditable(fixture);
    const period = this.periodForPhase(fixture.phase);
    this.validateEvent(fixture, dto, undefined, period);

    return this.prisma.$transaction(async (transaction) => {
      const event = await transaction.matchEvent.create({
        data: {
          fixtureId,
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
      await this.applyStatsDelta(transaction, event, 1);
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
    });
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
      await this.applyStatsDelta(transaction, existing, -1);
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
      await this.applyStatsDelta(transaction, updated, 1);
      await this.updateScore(transaction, existing.fixtureId, existing.fixture.homeTeamId, existing.fixture.awayTeamId);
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
    });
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
      await this.applyStatsDelta(transaction, event, -1);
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
    });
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

  private async applyStatsDelta(transaction: Prisma.TransactionClient, event: { fixtureId: string; playerId: string | null; relatedPlayerId: string | null; type: MatchEventType; teamId: string }, direction: number): Promise<void> {
    if (!event.playerId) return;
    const primary = await transaction.playerMatchStat.findUnique({ where: { fixtureId_playerId: { fixtureId: event.fixtureId, playerId: event.playerId } } });
    const goals = scoringEvents.includes(event.type) ? direction : 0;
    const saves = event.type === 'GOALKEEPER_SAVE' ? direction : 0;
    const yellowCards = event.type === 'YELLOW_CARD' ? direction : 0;
    const redCards = event.type === 'RED_CARD' ? direction : 0;
    const appeared = event.type === 'SUBSTITUTION' ? true : undefined;
    if (primary) {
      await transaction.playerMatchStat.update({ where: { id: primary.id }, data: { appeared: appeared ?? primary.appeared, goals: Math.max(0, primary.goals + goals), saves: Math.max(0, primary.saves + saves), yellowCards: Math.max(0, primary.yellowCards + yellowCards), redCards: Math.max(0, primary.redCards + redCards) } });
      } else if (direction > 0) {
        await transaction.playerMatchStat.create({ data: { fixtureId: event.fixtureId, playerId: event.playerId, teamId: event.teamId, appeared: true, goals: Math.max(0, goals), saves: Math.max(0, saves), yellowCards: Math.max(0, yellowCards), redCards: Math.max(0, redCards) } });
    }
    if (event.type === 'GOAL' && event.relatedPlayerId) {
      const assist = await transaction.playerMatchStat.findUnique({ where: { fixtureId_playerId: { fixtureId: event.fixtureId, playerId: event.relatedPlayerId } } });
      if (assist) {
        await transaction.playerMatchStat.update({ where: { id: assist.id }, data: { assists: Math.max(0, assist.assists + direction) } });
      } else if (direction > 0) {
        await transaction.playerMatchStat.create({ data: { fixtureId: event.fixtureId, playerId: event.relatedPlayerId, teamId: event.teamId, appeared: true, assists: 1 } });
      }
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
    fixture: { homeTeamId: string; awayTeamId: string; lineups: Array<{ teamId: string; playerId: string; role: string; isGoalkeeper: boolean }>; events: Array<{ id: string; teamId: string; playerId: string | null; relatedPlayerId: string | null; period: MatchPeriod; type: MatchEventType; minute: number; createdAt: Date }> },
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
      .filter((event) => event.id !== ignoredEventId && event.teamId === dto.teamId && this.eventIsBeforeOrAt(event, period, dto.minute))
      .sort((left, right) => this.eventOrder(left) - this.eventOrder(right))
      .forEach((event) => {
        if (event.type === 'SUBSTITUTION' && event.playerId && event.relatedPlayerId) {
          activePlayers.delete(event.relatedPlayerId);
          activePlayers.add(event.playerId);
        }
      });
    if (dto.type === 'SUBSTITUTION') {
      const substitutedOutPlayers = new Set(
        fixture.events
          .filter((event) => event.id !== ignoredEventId && event.teamId === dto.teamId && event.type === 'SUBSTITUTION' && this.eventIsBeforeOrAt(event, period, dto.minute))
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

  private eventIsBeforeOrAt(event: { period: MatchPeriod; minute: number }, period: MatchPeriod, minute: number): boolean {
    if (period === MatchPeriod.FIRST_HALF) return event.period === MatchPeriod.FIRST_HALF && event.minute <= minute;
    return event.period === MatchPeriod.FIRST_HALF || event.period === MatchPeriod.SECOND_HALF && event.minute <= minute;
  }

  private eventOrder(event: { period: MatchPeriod; minute: number; createdAt: Date }): number {
    return (event.period === MatchPeriod.SECOND_HALF ? 1_000_000_000_000_000 : 0) + event.minute * 1_000_000_000_000 + event.createdAt.getTime();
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
