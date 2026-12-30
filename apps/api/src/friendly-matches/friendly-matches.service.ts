import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { FixtureStatus, FriendlyMatchEventType, FriendlyTeamSide, MatchPeriod, MatchPhase, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { CreateFriendlyEventDto } from './dto/create-friendly-event.dto';
import { CreateFriendlyMatchDto } from './dto/create-friendly-match.dto';
import { UpdateFriendlyMatchDto } from './dto/update-friendly-match.dto';

const friendlyMatchInclude = {
  result: true,
  events: {
    include: { createdBy: { select: { id: true, fullName: true, username: true } } },
    orderBy: [{ period: 'asc' }, { minute: 'asc' }, { addedTime: 'asc' }, { createdAt: 'asc' }]
  }
} satisfies Prisma.FriendlyMatchInclude;

@Injectable()
export class FriendlyMatchesService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.friendlyMatch.findMany({
      include: {
        result: true,
        events: {
          orderBy: [{ period: 'asc' }, { minute: 'asc' }, { addedTime: 'asc' }, { createdAt: 'asc' }]
        }
      },
      orderBy: [{ matchDate: 'asc' }, { createdAt: 'desc' }]
    });
  }

  async findOne(id: string) {
    const match = await this.prisma.friendlyMatch.findUnique({ where: { id }, include: friendlyMatchInclude });
    if (!match) throw new NotFoundException('Friendly match not found');
    return match;
  }

  async create(dto: CreateFriendlyMatchDto, userId: string) {
    const homeTeamName = dto.homeTeamName.trim();
    const awayTeamName = dto.awayTeamName.trim();
    if (homeTeamName.length < 2 || awayTeamName.length < 2) {
      throw new BadRequestException('Both friendly-match team names must contain at least two characters');
    }
    return this.prisma.$transaction(async (transaction) => {
      const match = await transaction.friendlyMatch.create({
        data: {
          homeTeamName,
          awayTeamName,
          matchDate: dto.matchDate ? new Date(dto.matchDate) : null,
          kickOffTime: dto.kickOffTime?.trim() || null,
          venue: dto.venue?.trim() || null,
          createdById: userId
        },
        include: { result: true }
      });
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'FRIENDLY_MATCH_CREATED',
          entityType: 'FRIENDLY_MATCH',
          entityId: match.id,
          newValues: match as unknown as Prisma.InputJsonValue
        }
      });
      return match;
    });
  }

  async update(id: string, dto: UpdateFriendlyMatchDto, userId: string) {
    const existing = await this.getEditableMatch(id);
    const editableStatuses: FixtureStatus[] = [FixtureStatus.SCHEDULED, FixtureStatus.POSTPONED, FixtureStatus.CANCELLED];
    if (dto.status && !editableStatuses.includes(dto.status)) {
      throw new BadRequestException('Use the matchday controls to start or finish a friendly match');
    }
    const data: Prisma.FriendlyMatchUpdateInput = {};
    if (dto.homeTeamName !== undefined) {
      const homeTeamName = dto.homeTeamName.trim();
      if (homeTeamName.length < 2) throw new BadRequestException('The home team name must contain at least two characters');
      data.homeTeamName = homeTeamName;
    }
    if (dto.awayTeamName !== undefined) {
      const awayTeamName = dto.awayTeamName.trim();
      if (awayTeamName.length < 2) throw new BadRequestException('The away team name must contain at least two characters');
      data.awayTeamName = awayTeamName;
    }
    if (dto.matchDate !== undefined) data.matchDate = dto.matchDate ? new Date(dto.matchDate) : null;
    if (dto.kickOffTime !== undefined) data.kickOffTime = dto.kickOffTime?.trim() || null;
    if (dto.venue !== undefined) data.venue = dto.venue?.trim() || null;
    if (dto.status !== undefined) data.status = dto.status;
    if (Object.keys(data).length === 0) throw new BadRequestException('At least one friendly match field must be provided');
    data.updatedBy = { connect: { id: userId } };

    return this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.friendlyMatch.update({ where: { id }, data, include: { result: true } });
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'FRIENDLY_MATCH_UPDATED',
          entityType: 'FRIENDLY_MATCH',
          entityId: id,
          oldValues: existing as unknown as Prisma.InputJsonValue,
          newValues: updated as unknown as Prisma.InputJsonValue
        }
      });
      return updated;
    });
  }

  async publish(id: string, userId: string) {
    const existing = await this.prisma.friendlyMatch.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Friendly match not found');
    if (existing.status === FixtureStatus.CANCELLED) throw new ConflictException('A cancelled friendly match cannot be published');
    if (existing.isPublished) throw new ConflictException('Friendly match is already published');
    const published = await this.prisma.friendlyMatch.update({ where: { id }, data: { isPublished: true, updatedById: userId } });
    await this.prisma.auditLog.create({
      data: {
        userId,
        action: 'FRIENDLY_MATCH_PUBLISHED',
        entityType: 'FRIENDLY_MATCH',
        entityId: id,
        oldValues: existing as unknown as Prisma.InputJsonValue,
        newValues: published as unknown as Prisma.InputJsonValue
      }
    });
    return published;
  }

  async start(id: string, userId: string) {
    const match = await this.prisma.friendlyMatch.findUnique({ where: { id }, include: { result: true } });
    if (!match) throw new NotFoundException('Friendly match not found');
    const startableStatuses: FixtureStatus[] = [FixtureStatus.SCHEDULED, FixtureStatus.POSTPONED];
    if (!startableStatuses.includes(match.status) || match.phase !== MatchPhase.NOT_STARTED) {
      throw new ConflictException('This friendly match cannot be started');
    }
    const startedAt = new Date();
    await this.prisma.$transaction(async (transaction) => {
      await transaction.friendlyMatch.update({ where: { id }, data: { status: FixtureStatus.IN_PROGRESS, phase: MatchPhase.FIRST_HALF, firstHalfStartedAt: startedAt, updatedById: userId } });
      await transaction.friendlyMatchResult.upsert({ where: { friendlyMatchId: id }, create: { friendlyMatchId: id, homeGoals: 0, awayGoals: 0 }, update: {} });
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'FRIENDLY_MATCH_STARTED',
          entityType: 'FRIENDLY_MATCH',
          entityId: id,
          oldValues: { status: match.status, phase: match.phase },
          newValues: { status: FixtureStatus.IN_PROGRESS, phase: MatchPhase.FIRST_HALF }
        }
      });
    });
    return this.findOne(id);
  }

  async halfTime(id: string, userId: string) {
    return this.transitionPhase(id, userId, MatchPhase.FIRST_HALF, MatchPhase.HALF_TIME, 'FRIENDLY_MATCH_HALF_TIME', 'The friendly match is not in the first half');
  }

  async startSecondHalf(id: string, userId: string) {
    return this.transitionPhase(id, userId, MatchPhase.HALF_TIME, MatchPhase.SECOND_HALF, 'FRIENDLY_SECOND_HALF_STARTED', 'The friendly match is not at half-time');
  }

  async finish(id: string, userId: string) {
    return this.transitionPhase(id, userId, MatchPhase.SECOND_HALF, MatchPhase.FULL_TIME, 'FRIENDLY_MATCH_FULL_TIME', 'The second half must be started before ending the friendly match', FixtureStatus.COMPLETED);
  }

  async createEvent(id: string, dto: CreateFriendlyEventDto, userId: string) {
    const match = await this.getLiveMatch(id);
    if (dto.type !== FriendlyMatchEventType.GOAL) throw new BadRequestException('Only goal events are enabled for friendly matches');
    const period = match.phase === MatchPhase.FIRST_HALF ? MatchPeriod.FIRST_HALF : MatchPeriod.SECOND_HALF;
    return this.prisma.$transaction(async (transaction) => {
      const event = await transaction.friendlyMatchEvent.create({
        data: {
          friendlyMatchId: id,
          side: dto.side,
          type: dto.type,
          period,
          minute: dto.minute,
          addedTime: dto.addedTime,
          scorerName: dto.scorerName?.trim() || null,
          notes: dto.notes?.trim() || null,
          createdById: userId
        },
        include: { createdBy: { select: { id: true, fullName: true, username: true } } }
      });
      await this.updateScore(transaction, id);
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'FRIENDLY_MATCH_EVENT_CREATED',
          entityType: 'FRIENDLY_MATCH_EVENT',
          entityId: event.id,
          newValues: event as unknown as Prisma.InputJsonValue
        }
      });
      return event;
    });
  }

  async removeEvent(eventId: string, userId: string) {
    const event = await this.prisma.friendlyMatchEvent.findUnique({ where: { id: eventId }, include: { friendlyMatch: true } });
    if (!event) throw new NotFoundException('Friendly match event not found');
    this.ensureLive(event.friendlyMatch);
    return this.prisma.$transaction(async (transaction) => {
      await transaction.friendlyMatchEvent.delete({ where: { id: eventId } });
      await this.updateScore(transaction, event.friendlyMatchId);
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'FRIENDLY_MATCH_EVENT_DELETED',
          entityType: 'FRIENDLY_MATCH_EVENT',
          entityId: eventId,
          oldValues: event as unknown as Prisma.InputJsonValue
        }
      });
      return { deleted: true, eventId };
    });
  }

  async publicMatches() {
    return this.prisma.friendlyMatch.findMany({
      where: { isPublished: true },
      include: { result: true, events: { orderBy: [{ period: 'asc' }, { minute: 'asc' }, { addedTime: 'asc' }, { createdAt: 'asc' }] } },
      orderBy: [{ matchDate: 'asc' }, { createdAt: 'desc' }]
    });
  }

  async publicLiveMatches() {
    return this.prisma.friendlyMatch.findMany({
      where: { isPublished: true, status: FixtureStatus.IN_PROGRESS },
      include: { result: true, events: { orderBy: [{ period: 'asc' }, { minute: 'asc' }, { addedTime: 'asc' }, { createdAt: 'asc' }] } },
      orderBy: [{ matchDate: 'asc' }, { createdAt: 'asc' }]
    });
  }

  private async updateScore(transaction: Prisma.TransactionClient, id: string): Promise<void> {
    const events = await transaction.friendlyMatchEvent.findMany({ where: { friendlyMatchId: id } });
    const homeGoals = events.filter((event) => event.side === FriendlyTeamSide.HOME && event.type === FriendlyMatchEventType.GOAL).length;
    const awayGoals = events.filter((event) => event.side === FriendlyTeamSide.AWAY && event.type === FriendlyMatchEventType.GOAL).length;
    await transaction.friendlyMatchResult.upsert({
      where: { friendlyMatchId: id },
      create: { friendlyMatchId: id, homeGoals, awayGoals },
      update: { homeGoals, awayGoals }
    });
  }

  private async transitionPhase(id: string, userId: string, expectedPhase: MatchPhase, nextPhase: MatchPhase, action: string, message: string, nextStatus?: FixtureStatus) {
    const match = await this.prisma.friendlyMatch.findUnique({ where: { id }, select: { id: true, status: true, phase: true } });
    if (!match) throw new NotFoundException('Friendly match not found');
    if (match.status !== FixtureStatus.IN_PROGRESS || match.phase !== expectedPhase) throw new ConflictException(message);
    const changedAt = new Date();
    const data: Prisma.FriendlyMatchUpdateInput = { phase: nextPhase, updatedBy: { connect: { id: userId } } };
    if (nextStatus) data.status = nextStatus;
    if (nextPhase === MatchPhase.HALF_TIME) data.halfTimeAt = changedAt;
    if (nextPhase === MatchPhase.SECOND_HALF) data.secondHalfStartedAt = changedAt;
    if (nextPhase === MatchPhase.FULL_TIME) data.fullTimeAt = changedAt;
    await this.prisma.$transaction(async (transaction) => {
      await transaction.friendlyMatch.update({ where: { id }, data });
      await transaction.auditLog.create({
        data: {
          userId,
          action,
          entityType: 'FRIENDLY_MATCH',
          entityId: id,
          oldValues: { status: match.status, phase: match.phase },
          newValues: { status: nextStatus ?? match.status, phase: nextPhase }
        }
      });
    });
    return this.findOne(id);
  }

  private async getEditableMatch(id: string) {
    const match = await this.prisma.friendlyMatch.findUnique({ where: { id }, include: { result: true } });
    if (!match) throw new NotFoundException('Friendly match not found');
    if (match.phase !== MatchPhase.NOT_STARTED) throw new ConflictException('A friendly match cannot be edited after it starts');
    return match;
  }

  private async getLiveMatch(id: string) {
    const match = await this.prisma.friendlyMatch.findUnique({ where: { id } });
    if (!match) throw new NotFoundException('Friendly match not found');
    this.ensureLive(match);
    return match;
  }

  private ensureLive(match: { status: FixtureStatus; phase: MatchPhase }): void {
    const activePhases: MatchPhase[] = [MatchPhase.FIRST_HALF, MatchPhase.SECOND_HALF];
    if (match.status !== FixtureStatus.IN_PROGRESS || !activePhases.includes(match.phase)) {
      throw new ConflictException('Friendly match events can only be recorded during an active half');
    }
  }
}
