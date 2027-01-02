import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { LineupRole, MatchEventType, MatchPeriod, MatchPhase, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AssignEventPlayerDto } from './dto/assign-event-player.dto';
import { CreateMatchEventDto } from './dto/create-match-event.dto';
import { UpdateMatchEventDto } from './dto/update-match-event.dto';
import { PlayerStatisticsService } from '../players/player-statistics.service';
import { MATCH_TOTAL_MINUTES, toMatchMinute } from './match-minutes.rules';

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
    const normalized = this.normalizeEventPlayers(dto);
    this.validateBasicEventShape(fixture, { ...dto, ...normalized });

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const resolved = await this.resolveEventPlayersAndLineup(transaction, fixture, { ...dto, ...normalized }, userId, undefined, period);
        const event = await transaction.matchEvent.create({
          data: {
            fixtureId,
            idempotencyKey: normalizedIdempotencyKey,
            teamId: dto.teamId,
            playerId: resolved.playerId,
            relatedPlayerId: resolved.relatedPlayerId ?? null,
            unlistedPlayerName: null,
            unlistedRelatedPlayerName: null,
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
        await this.playerStatisticsService.rebuildLiveStats(transaction, fixtureId);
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
    const normalized = this.normalizeEventPlayers(dto);
    this.validateBasicEventShape(existing.fixture, { ...dto, ...normalized }, eventId);

    return this.prisma.$transaction(async (transaction) => {
      const resolved = await this.resolveEventPlayersAndLineup(transaction, existing.fixture, { ...dto, ...normalized }, userId, eventId, existing.period);
      const updated = await transaction.matchEvent.update({
        where: { id: eventId },
        data: {
          teamId: dto.teamId,
          playerId: resolved.playerId,
          relatedPlayerId: resolved.relatedPlayerId ?? null,
          unlistedPlayerName: null,
          unlistedRelatedPlayerName: null,
          type: dto.type,
          minute: dto.minute,
          addedTime: dto.addedTime,
          notes: dto.notes?.trim() || null
        },
        include: { team: true, player: true, relatedPlayer: true }
      });
      await this.updateScore(transaction, existing.fixtureId, existing.fixture.homeTeamId, existing.fixture.awayTeamId);
      await this.playerStatisticsService.rebuildLiveStats(transaction, existing.fixtureId);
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

  async assignPlayer(eventId: string, dto: AssignEventPlayerDto, userId: string) {
    const existing = await this.prisma.matchEvent.findUnique({
      where: { id: eventId },
      include: { fixture: { include: { lineups: true, result: true, events: true } } }
    });
    if (!existing) {
      throw new NotFoundException('Match event not found');
    }
    this.ensureAssignable(existing.fixture);
    const nextPlayerId = dto.playerId.trim();
    if (!nextPlayerId) {
      throw new BadRequestException('Select a player from the saved lineup');
    }
    const nextRelatedPlayerId = dto.relatedPlayerId !== undefined
      ? (dto.relatedPlayerId.trim() || undefined)
      : (existing.relatedPlayerId ?? undefined);
    const nextUnlistedRelatedName = dto.relatedPlayerId !== undefined
      ? undefined
      : (nextRelatedPlayerId ? undefined : (existing.unlistedRelatedPlayerName ?? undefined));

    const validationDto: CreateMatchEventDto = {
      type: existing.type,
      teamId: existing.teamId,
      playerId: nextPlayerId,
      relatedPlayerId: nextRelatedPlayerId,
      unlistedRelatedPlayerName: nextUnlistedRelatedName,
      minute: existing.minute,
      addedTime: existing.addedTime ?? undefined,
      notes: existing.notes ?? undefined
    };
    this.validateEvent(existing.fixture, validationDto, eventId, existing.period);

    return this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.matchEvent.update({
        where: { id: eventId },
        data: {
          playerId: nextPlayerId,
          unlistedPlayerName: null,
          relatedPlayerId: nextRelatedPlayerId ?? null,
          unlistedRelatedPlayerName: nextUnlistedRelatedName ?? null
        },
        include: { team: true, player: true, relatedPlayer: true }
      });
      await this.updateScore(transaction, existing.fixtureId, existing.fixture.homeTeamId, existing.fixture.awayTeamId);
      await this.playerStatisticsService.rebuildLiveStats(transaction, existing.fixtureId);
      await this.playerStatisticsService.rebuildAutomaticMinutes(
        transaction,
        existing.fixtureId,
        existing.fixture.phase === MatchPhase.FULL_TIME ? MATCH_TOTAL_MINUTES : undefined
      );
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'MATCH_EVENT_PLAYER_ASSIGNED',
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
      await this.playerStatisticsService.rebuildLiveStats(transaction, event.fixtureId);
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

  private ensureAssignable(fixture: { status: string; phase: MatchPhase; result: { status: string } | null }): void {
    if (fixture.phase === MatchPhase.NOT_STARTED || fixture.status === 'COMPLETED' || fixture.status === 'CANCELLED') {
      throw new ConflictException('Players can only be assigned after kickoff and before the match is completed');
    }
    if (fixture.result?.status === 'SUBMITTED' || fixture.result?.status === 'APPROVED') {
      throw new ConflictException('Events cannot be changed after the result is submitted');
    }
  }

  private normalizeEventPlayers(dto: CreateMatchEventDto): {
    playerId?: string;
    relatedPlayerId?: string;
    unlistedPlayerName?: string;
    unlistedRelatedPlayerName?: string;
  } {
    const playerId = dto.playerId?.trim() || undefined;
    const relatedPlayerId = dto.relatedPlayerId?.trim() || undefined;
    const unlistedPlayerName = dto.unlistedPlayerName?.trim().replace(/\s+/g, ' ') || undefined;
    const unlistedRelatedPlayerName = dto.unlistedRelatedPlayerName?.trim().replace(/\s+/g, ' ') || undefined;
    return { playerId, relatedPlayerId, unlistedPlayerName, unlistedRelatedPlayerName };
  }

  private normalizeNameKey(value: string): string {
    return value.trim().replace(/\s+/g, ' ').toLowerCase();
  }

  private validateBasicEventShape(
    fixture: { homeTeamId: string; awayTeamId: string; events: Array<{ id: string; teamId: string; type: MatchEventType }> },
    dto: CreateMatchEventDto,
    ignoredEventId?: string
  ): void {
    const teamIds = new Set([fixture.homeTeamId, fixture.awayTeamId]);
    if (!teamIds.has(dto.teamId)) {
      throw new BadRequestException('The event team must be one of the participating teams');
    }
    if (dto.playerId && dto.unlistedPlayerName) {
      throw new BadRequestException('Choose a lineup player or type a player name, not both');
    }
    if (!dto.playerId && !dto.unlistedPlayerName) {
      throw new BadRequestException('Select a player or type the player name for this event');
    }
    if (dto.unlistedPlayerName && dto.unlistedPlayerName.length < 2) {
      throw new BadRequestException('Typed player name must contain at least 2 characters');
    }
    if (dto.relatedPlayerId && dto.unlistedRelatedPlayerName) {
      throw new BadRequestException('Choose a second player or type a name, not both');
    }
    if (dto.unlistedRelatedPlayerName && dto.unlistedRelatedPlayerName.length < 2) {
      throw new BadRequestException('Typed second player name must contain at least 2 characters');
    }
    if (dto.type === 'SUBSTITUTION' && !dto.relatedPlayerId && !dto.unlistedRelatedPlayerName) {
      throw new BadRequestException('A substitution requires the player coming on and the player leaving');
    }
    if (dto.type === 'SUBSTITUTION') {
      const substitutionsUsed = fixture.events.filter((event) => event.id !== ignoredEventId && event.teamId === dto.teamId && event.type === 'SUBSTITUTION').length;
      if (substitutionsUsed >= 5) {
        throw new BadRequestException('A team is allowed a maximum of five substitutions per match');
      }
    }
    if (dto.type !== 'GOAL' && dto.type !== 'SUBSTITUTION' && (dto.relatedPlayerId || dto.unlistedRelatedPlayerName)) {
      throw new BadRequestException('Only goals and substitutions can reference a second player');
    }
    if (dto.playerId && dto.relatedPlayerId && dto.relatedPlayerId === dto.playerId) {
      throw new BadRequestException('An event cannot refer to the same player twice');
    }
  }

  private async resolveEventPlayersAndLineup(
    transaction: Prisma.TransactionClient,
    fixture: {
      id: string;
      competitionId: string;
      homeTeamId: string;
      awayTeamId: string;
      lineups: Array<{ teamId: string; playerId: string; role: string; isGoalkeeper: boolean }>;
      events: Array<{ id: string; teamId: string; playerId: string | null; relatedPlayerId: string | null; period: MatchPeriod; type: MatchEventType; minute: number; addedTime: number | null; createdAt: Date }>;
    },
    dto: CreateMatchEventDto,
    userId: string,
    ignoredEventId?: string,
    period: MatchPeriod = MatchPeriod.FIRST_HALF
  ): Promise<{ playerId: string; relatedPlayerId?: string }> {
    const workingLineups = fixture.lineups.map((lineup) => ({ ...lineup }));
    const existingLineupPlayerIds = new Set(
      workingLineups.filter((lineup) => lineup.teamId === dto.teamId).map((lineup) => lineup.playerId)
    );
    const needsRegistrationLookup = Boolean(
      dto.unlistedPlayerName ||
      dto.unlistedRelatedPlayerName ||
      (dto.playerId && !existingLineupPlayerIds.has(dto.playerId)) ||
      (dto.relatedPlayerId && !existingLineupPlayerIds.has(dto.relatedPlayerId))
    );
    const teamRegistrations = needsRegistrationLookup
      ? await transaction.playerRegistration.findMany({
          where: { competitionId: fixture.competitionId, teamId: dto.teamId, status: 'ACTIVE' },
          include: { player: { select: { id: true, fullName: true } } }
        })
      : [];

    const ensurePlayerOnLineup = async (
      playerId: string,
      desiredRole: LineupRole,
      isGoalkeeperContext: boolean
    ): Promise<void> => {
      const existingEntry = workingLineups.find((lineup) => lineup.teamId === dto.teamId && lineup.playerId === playerId);
      const teamLineups = workingLineups.filter((lineup) => lineup.teamId === dto.teamId);
      if (existingEntry) {
        if (isGoalkeeperContext && existingEntry.role === LineupRole.STARTER && !existingEntry.isGoalkeeper) {
          const hasStartingGk = teamLineups.some((lineup) => lineup.role === LineupRole.STARTER && lineup.isGoalkeeper);
          if (!hasStartingGk) {
            await transaction.matchLineup.update({
              where: { fixtureId_playerId: { fixtureId: fixture.id, playerId } },
              data: { isGoalkeeper: true }
            });
            existingEntry.isGoalkeeper = true;
            await transaction.auditLog.create({
              data: {
                userId,
                action: 'LINEUP_GOALKEEPER_DESIGNATED_FROM_EVENT',
                entityType: 'FIXTURE',
                entityId: fixture.id,
                newValues: { teamId: dto.teamId, playerId, isGoalkeeper: true }
              }
            });
          }
        }
        return;
      }
      const starterCount = teamLineups.filter((lineup) => lineup.role === LineupRole.STARTER).length;
      if (desiredRole === LineupRole.STARTER && starterCount >= 11) {
        throw new BadRequestException('This team already has 11 starters in the lineup. Add another player as a substitute and record a substitution first.');
      }
      let isGoalkeeper = false;
      if (isGoalkeeperContext && desiredRole === LineupRole.STARTER) {
        if (teamLineups.some((lineup) => lineup.role === LineupRole.STARTER && lineup.isGoalkeeper)) {
          throw new BadRequestException('This team already has a designated starting goalkeeper. Add a substitute goalkeeper and record a substitution first.');
        }
        isGoalkeeper = true;
      }
      await transaction.matchLineup.create({
        data: {
          fixtureId: fixture.id,
          playerId,
          teamId: dto.teamId,
          role: desiredRole,
          isCaptain: false,
          isGoalkeeper,
          createdById: userId
        }
      });
      workingLineups.push({ teamId: dto.teamId, playerId, role: desiredRole, isGoalkeeper });
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'LINEUP_AUTO_ADDED',
          entityType: 'FIXTURE',
          entityId: fixture.id,
          newValues: { teamId: dto.teamId, playerId, role: desiredRole, isGoalkeeper }
        }
      });
    };

    const resolveSingle = async (
      playerId: string | undefined,
      typedName: string | undefined,
      desiredRole: LineupRole,
      isGoalkeeperContext: boolean
    ): Promise<string> => {
      if (playerId) {
        if (!existingLineupPlayerIds.has(playerId)) {
          const activeReg = teamRegistrations.find((registration) => registration.playerId === playerId);
          if (!activeReg) {
            throw new BadRequestException('Selected player must be actively registered to this team');
          }
        }
        await ensurePlayerOnLineup(playerId, desiredRole, isGoalkeeperContext);
        return playerId;
      }
      const cleanedName = typedName!.trim().replace(/\s+/g, ' ');
      const normalizedKey = this.normalizeNameKey(cleanedName);
      let existingReg = teamRegistrations.find((registration) => this.normalizeNameKey(registration.player.fullName) === normalizedKey);
      if (!existingReg) {
        const player = await transaction.player.create({
          data: { fullName: cleanedName, isOutsideOtwetiri: false }
        });
        const registration = await transaction.playerRegistration.create({
          data: {
            playerId: player.id,
            teamId: dto.teamId,
            competitionId: fixture.competitionId,
            registeredById: userId
          },
          include: { player: { select: { id: true, fullName: true } } }
        });
        await transaction.auditLog.create({
          data: {
            userId,
            action: 'PLAYER_REGISTERED',
            entityType: 'PLAYER_REGISTRATION',
            entityId: registration.id,
            newValues: { playerId: player.id, teamId: dto.teamId, competitionId: fixture.competitionId, autoAddedFromLiveEvent: true }
          }
        });
        existingReg = registration;
        teamRegistrations.push(registration);
      }
      await ensurePlayerOnLineup(existingReg.playerId, desiredRole, isGoalkeeperContext);
      return existingReg.playerId;
    };

    const primaryRole = dto.type === 'SUBSTITUTION' ? LineupRole.SUBSTITUTE : LineupRole.STARTER;
    const resolvedPlayerId = await resolveSingle(
      dto.playerId,
      dto.unlistedPlayerName,
      primaryRole,
      dto.type === 'GOALKEEPER_SAVE'
    );
    let resolvedRelatedPlayerId: string | undefined;
    if (dto.relatedPlayerId || dto.unlistedRelatedPlayerName) {
      resolvedRelatedPlayerId = await resolveSingle(
        dto.relatedPlayerId,
        dto.unlistedRelatedPlayerName,
        LineupRole.STARTER,
        false
      );
    }

    this.validateEvent(
      { ...fixture, lineups: workingLineups },
      {
        ...dto,
        playerId: resolvedPlayerId,
        relatedPlayerId: resolvedRelatedPlayerId,
        unlistedPlayerName: undefined,
        unlistedRelatedPlayerName: undefined
      },
      ignoredEventId,
      period
    );
    return { playerId: resolvedPlayerId, relatedPlayerId: resolvedRelatedPlayerId };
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
    if (dto.playerId && dto.unlistedPlayerName) {
      throw new BadRequestException('Choose a lineup player or type an unlisted player name, not both');
    }
    if (!dto.playerId && !dto.unlistedPlayerName) {
      throw new BadRequestException('Select a player or type the player name for this event');
    }
    if (dto.unlistedPlayerName && dto.unlistedPlayerName.length < 2) {
      throw new BadRequestException('Typed player name must contain at least 2 characters');
    }
    if (dto.relatedPlayerId && dto.unlistedRelatedPlayerName) {
      throw new BadRequestException('Choose a second lineup player or type an unlisted name, not both');
    }
    if (dto.unlistedRelatedPlayerName && dto.unlistedRelatedPlayerName.length < 2) {
      throw new BadRequestException('Typed second player name must contain at least 2 characters');
    }
    if (dto.type === 'SUBSTITUTION' && !dto.relatedPlayerId && !dto.unlistedRelatedPlayerName) {
      throw new BadRequestException('A substitution requires the player coming on and the player leaving');
    }
    if (dto.type === 'SUBSTITUTION') {
      const substitutionsUsed = fixture.events.filter((event) => event.id !== ignoredEventId && event.teamId === dto.teamId && event.type === 'SUBSTITUTION').length;
      if (substitutionsUsed >= 5) {
        throw new BadRequestException('A team is allowed a maximum of five substitutions per match');
      }
    }
    if (dto.type !== 'GOAL' && dto.type !== 'SUBSTITUTION' && (dto.relatedPlayerId || dto.unlistedRelatedPlayerName)) {
      throw new BadRequestException('Only goals and substitutions can reference a second player');
    }
    if (dto.playerId && dto.relatedPlayerId && dto.relatedPlayerId === dto.playerId) {
      throw new BadRequestException('An event cannot refer to the same player twice');
    }
    if (!dto.playerId && !dto.relatedPlayerId) {
      return;
    }

    const lineupPlayers = new Map(fixture.lineups.filter((lineup) => lineup.teamId === dto.teamId).map((lineup) => [lineup.playerId, lineup]));
    const primary = dto.playerId ? lineupPlayers.get(dto.playerId) : undefined;
    if (dto.playerId && !primary) {
      throw new BadRequestException('Selected player must be part of the team lineup');
    }
    if (dto.relatedPlayerId && !lineupPlayers.has(dto.relatedPlayerId)) {
      throw new BadRequestException('Second player must be part of the team lineup');
    }
    if (dto.type === 'SUBSTITUTION' && primary && primary.role !== 'SUBSTITUTE') {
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
      if (dto.playerId) {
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
      }
      if (dto.relatedPlayerId && !activePlayers.has(dto.relatedPlayerId)) {
        throw new BadRequestException('The player leaving must currently be on the field');
      }
    } else if (dto.playerId && !activePlayers.has(dto.playerId)) {
      throw new BadRequestException('Only players currently on the field can receive live events');
    }
    if (dto.type === 'GOAL' && dto.relatedPlayerId && !activePlayers.has(dto.relatedPlayerId)) {
      throw new BadRequestException('The assisting player must currently be on the field');
    }
    if (dto.type === 'GOALKEEPER_SAVE' && primary && !primary.isGoalkeeper) {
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

  private eventSnapshot(event: { id: string; fixtureId: string; teamId: string; playerId: string | null; relatedPlayerId: string | null; unlistedPlayerName: string | null; unlistedRelatedPlayerName: string | null; period: MatchPeriod; type: MatchEventType; minute: number; addedTime: number | null; notes: string | null }): Prisma.InputJsonObject {
    return {
      id: event.id,
      fixtureId: event.fixtureId,
      teamId: event.teamId,
      playerId: event.playerId,
      relatedPlayerId: event.relatedPlayerId,
      unlistedPlayerName: event.unlistedPlayerName,
      unlistedRelatedPlayerName: event.unlistedRelatedPlayerName,
      period: event.period,
      type: event.type,
      minute: event.minute,
      addedTime: event.addedTime,
      notes: event.notes
    };
  }
}
