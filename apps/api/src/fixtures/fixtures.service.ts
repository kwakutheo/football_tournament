import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { FixtureStatus, LineupRole, MatchPhase, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { SaveLineupDto } from './dto/save-lineup.dto';
import { StartFixtureDto } from './dto/start-fixture.dto';
import { UpdateFixtureDto } from './dto/update-fixture.dto';
import { buildOfficialFixtures } from './fixture.rules';
import { PlayerStatisticsService } from '../players/player-statistics.service';
import { MATCH_TOTAL_MINUTES } from '../match-events/match-minutes.rules';

const fixtureInclude = {
  homeTeam: true,
  awayTeam: true,
  result: true
} as const;

const scheduleStatuses: FixtureStatus[] = [
  FixtureStatus.SCHEDULED,
  FixtureStatus.POSTPONED,
  FixtureStatus.CANCELLED
];

@Injectable()
export class FixturesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly playerStatisticsService: PlayerStatisticsService
  ) {}

  async findByCompetition(competitionId: string) {
    await this.ensureCompetition(competitionId);
    return this.prisma.fixture.findMany({
      where: { competitionId },
      include: fixtureInclude,
      orderBy: { matchNumber: 'asc' }
    });
  }

  matchdayTournaments() {
    return this.prisma.tournament.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        seasonLabel: true,
        status: true,
        competitions: {
          orderBy: { code: 'asc' },
          select: {
            id: true,
            code: true,
            fixtures: {
              orderBy: { matchNumber: 'asc' },
              select: {
                id: true,
                competitionId: true,
                matchNumber: true,
                status: true,
                phase: true,
                homeTeam: true,
                awayTeam: true,
                result: { select: { homeGoals: true, awayGoals: true, status: true } }
              }
            }
          }
        }
      }
    });
  }

  async generate(competitionId: string, userId: string) {
    const competition = await this.prisma.competition.findUnique({
      where: { id: competitionId },
      include: {
        teams: true,
        ballot: { include: { assignments: true } },
        fixtures: true
      }
    });

    if (!competition) {
      throw new NotFoundException('Competition not found');
    }
    if (competition.fixtures.length > 0) {
      throw new ConflictException('Fixtures have already been generated for this competition');
    }
    if (!competition.ballot || competition.ballot.status !== 'CONFIRMED') {
      throw new ConflictException('The competition ballot must be confirmed before generating fixtures');
    }

    const assignmentNumbers = new Map(competition.ballot.assignments.map(({ teamId, drawnNumber }) => [teamId, drawnNumber]));
    const fixtures = buildOfficialFixtures(
      competition.teams.map((team) => ({ id: team.id, teamNumber: assignmentNumbers.get(team.id) ?? null }))
    );

    return this.prisma.$transaction(async (transaction) => {
      await transaction.fixture.createMany({
        data: fixtures.map((fixture) => ({
          competitionId,
          matchNumber: fixture.matchNumber,
          homeTeamId: fixture.homeTeamId,
          awayTeamId: fixture.awayTeamId,
          createdById: userId
        }))
      });

      const generated = await transaction.fixture.findMany({
        where: { competitionId },
        include: fixtureInclude,
        orderBy: { matchNumber: 'asc' }
      });

      await transaction.auditLog.create({
        data: {
          userId,
          action: 'FIXTURES_GENERATED',
          entityType: 'COMPETITION',
          entityId: competitionId,
          newValues: generated as unknown as Prisma.InputJsonValue
        }
      });

      return generated;
    });
  }

  async findOne(fixtureId: string) {
    return this.getFixture(fixtureId);
  }

  async matchday(fixtureId: string) {
    const fixture = await this.prisma.fixture.findUnique({
      where: { id: fixtureId },
      include: {
        homeTeam: true,
        awayTeam: true,
        result: true,
        lineups: { include: { player: true, team: true }, orderBy: [{ teamId: 'asc' }, { role: 'asc' }, { player: { fullName: 'asc' } }] },
        events: {
          include: {
            team: true,
            player: true,
            relatedPlayer: true,
            createdBy: { select: { id: true, fullName: true, username: true } }
          },
          orderBy: [{ period: 'asc' }, { minute: 'asc' }, { addedTime: 'asc' }, { createdAt: 'asc' }]
        }
      }
    });
    if (!fixture) {
      throw new NotFoundException('Fixture not found');
    }
    return fixture;
  }

  async previousLineup(fixtureId: string, teamId: string) {
    const fixture = await this.prisma.fixture.findUnique({ where: { id: fixtureId } });
    if (!fixture) {
      throw new NotFoundException('Fixture not found');
    }
    if (teamId !== fixture.homeTeamId && teamId !== fixture.awayTeamId) {
      throw new BadRequestException('Team does not belong to this fixture');
    }
    const previousFixture = await this.prisma.fixture.findFirst({
      where: {
        id: { not: fixtureId },
        competitionId: fixture.competitionId,
        OR: [{ homeTeamId: teamId }, { awayTeamId: teamId }],
        lineups: { some: { teamId } }
      },
      orderBy: [{ matchNumber: 'desc' }],
      include: {
        lineups: { where: { teamId } }
      }
    });
    if (!previousFixture) {
      return { sourceFixture: null, entries: [] };
    }
    const activeRegistrations = await this.prisma.playerRegistration.findMany({
      where: { competitionId: fixture.competitionId, teamId, status: 'ACTIVE' },
      select: { playerId: true }
    });
    const activeIds = new Set(activeRegistrations.map((registration) => registration.playerId));
    const entries = previousFixture.lineups
      .filter((lineup) => activeIds.has(lineup.playerId))
      .map((lineup) => ({
        playerId: lineup.playerId,
        teamId: lineup.teamId,
        role: lineup.role,
        isCaptain: lineup.isCaptain,
        isGoalkeeper: lineup.isGoalkeeper,
        shirtNumber: lineup.shirtNumber ?? undefined
      }));
    return {
      sourceFixture: {
        id: previousFixture.id,
        matchNumber: previousFixture.matchNumber,
        matchDate: previousFixture.matchDate
      },
      entries
    };
  }

  async saveLineup(fixtureId: string, dto: SaveLineupDto, userId: string) {
    const fixture = await this.prisma.fixture.findUnique({
      where: { id: fixtureId },
      include: { homeTeam: true, awayTeam: true, result: true, events: true }
    });
    if (!fixture) {
      throw new NotFoundException('Fixture not found');
    }
    if (fixture.status === FixtureStatus.COMPLETED || fixture.status === FixtureStatus.CANCELLED) {
      throw new ConflictException('The lineup cannot be changed for a completed or cancelled fixture');
    }
    if (fixture.result?.status === 'SUBMITTED' || fixture.result?.status === 'APPROVED') {
      throw new ConflictException('The lineup cannot be changed after the result has been submitted');
    }
    const validTeams = new Map([
      [fixture.homeTeamId, fixture.homeTeam],
      [fixture.awayTeamId, fixture.awayTeam]
    ]);
    if (dto.teamId && !validTeams.has(dto.teamId)) {
      throw new BadRequestException('Selected team does not belong to this fixture');
    }
    const targetTeams = dto.teamId ? [validTeams.get(dto.teamId)!] : [fixture.homeTeam, fixture.awayTeam];
    const targetTeamIds = new Set(targetTeams.map((team) => team.id));

    const playerIds = dto.entries.map((entry) => entry.playerId);
    if (new Set(playerIds).size !== playerIds.length) {
      throw new BadRequestException('A player can only appear once in a match lineup');
    }
    if (dto.entries.some((entry) => !targetTeamIds.has(entry.teamId))) {
      throw new BadRequestException(dto.teamId ? 'Every lineup entry must belong to the selected team' : 'Lineup players must belong to one of the participating teams');
    }
    const shirtNumbersByTeam = new Map<string, Set<number>>();
    for (const entry of dto.entries) {
      if (entry.shirtNumber === undefined) continue;
      const shirtNumbers = shirtNumbersByTeam.get(entry.teamId) ?? new Set<number>();
      if (shirtNumbers.has(entry.shirtNumber)) {
        throw new BadRequestException('Every shirt number must be unique within each team lineup');
      }
      shirtNumbers.add(entry.shirtNumber);
      shirtNumbersByTeam.set(entry.teamId, shirtNumbers);
    }
    const captainCounts = new Map<string, number>();
    const starterCounts = new Map<string, number>();
    for (const entry of dto.entries) {
      if (entry.isCaptain && entry.role !== LineupRole.STARTER) {
        throw new BadRequestException('Only a starting player can be named captain');
      }
      if (entry.isCaptain) captainCounts.set(entry.teamId, (captainCounts.get(entry.teamId) ?? 0) + 1);
      if (entry.role === LineupRole.STARTER) starterCounts.set(entry.teamId, (starterCounts.get(entry.teamId) ?? 0) + 1);
    }
    if ([...captainCounts.values()].some((count) => count > 1)) {
      throw new BadRequestException('Each team can have only one captain');
    }
    if ([...starterCounts.values()].some((count) => count > 11)) {
      throw new BadRequestException('A team lineup cannot have more than eleven starters');
    }
    for (const team of targetTeams) {
      const teamEntries = dto.entries.filter((entry) => entry.teamId === team.id);
      const starters = teamEntries.filter((entry) => entry.role === LineupRole.STARTER);
      const startingGoalkeepers = starters.filter((entry) => entry.isGoalkeeper);
      if (startingGoalkeepers.length > 1) {
        throw new BadRequestException(`${team.name} can only have one designated starting goalkeeper`);
      }
    }
    const submittedPlayerIdSet = new Set(playerIds);
    const referencedEventPlayerIds = new Set<string>();
    for (const event of fixture.events) {
      if (!targetTeamIds.has(event.teamId)) continue;
      if (event.playerId) referencedEventPlayerIds.add(event.playerId);
      if (event.relatedPlayerId) referencedEventPlayerIds.add(event.relatedPlayerId);
    }
    for (const referencedId of referencedEventPlayerIds) {
      if (!submittedPlayerIdSet.has(referencedId)) {
        throw new ConflictException('A player referenced by a recorded match event cannot be removed from the lineup');
      }
    }
    const registrations = await this.prisma.playerRegistration.findMany({
      where: { competitionId: fixture.competitionId, status: 'ACTIVE', playerId: { in: playerIds } }
    });
    const registrationByPlayer = new Map(registrations.map((registration) => [registration.playerId, registration.teamId]));
    if (registrations.length !== playerIds.length || dto.entries.some((entry) => registrationByPlayer.get(entry.playerId) !== entry.teamId)) {
      throw new BadRequestException('Every lineup player must be actively registered to the selected team');
    }

    const lateEntry = fixture.phase !== MatchPhase.NOT_STARTED;
    await this.prisma.$transaction(async (transaction) => {
      const deleteWhere: Prisma.MatchLineupWhereInput = dto.teamId ? { fixtureId, teamId: dto.teamId } : { fixtureId };
      const previous = await transaction.matchLineup.findMany({ where: deleteWhere });
      await transaction.matchLineup.deleteMany({ where: deleteWhere });
      await transaction.matchLineup.createMany({
        data: dto.entries.map((entry) => ({
          fixtureId,
          playerId: entry.playerId,
          teamId: entry.teamId,
          role: entry.role,
          isCaptain: entry.isCaptain,
          isGoalkeeper: entry.isGoalkeeper ?? false,
          shirtNumber: entry.shirtNumber,
          createdById: userId
        }))
      });
      if (lateEntry) {
        await transaction.playerMatchStat.deleteMany({
          where: {
            fixtureId,
            teamId: { in: [...targetTeamIds] },
            playerId: { notIn: playerIds }
          }
        });
        await this.playerStatisticsService.rebuildLiveStats(transaction, fixtureId);
        await this.playerStatisticsService.rebuildAutomaticMinutes(
          transaction,
          fixtureId,
          fixture.phase === MatchPhase.FULL_TIME ? MATCH_TOTAL_MINUTES : undefined
        );
      }
      const current = await transaction.matchLineup.findMany({ where: deleteWhere });
      await transaction.auditLog.create({
        data: {
          userId,
          action: lateEntry ? 'LATE_LINEUP_SAVED' : 'LINEUP_SAVED',
          entityType: 'FIXTURE',
          entityId: fixtureId,
          oldValues: previous as unknown as Prisma.InputJsonValue,
          newValues: { teamId: dto.teamId ?? null, lateEntry, entries: current } as unknown as Prisma.InputJsonValue
        }
      });
    }, { maxWait: 10000, timeout: 20000 });
    return this.matchday(fixtureId);
  }

  async start(fixtureId: string, userId: string, dto?: StartFixtureDto) {
    const allowWithoutLineups = Boolean(dto?.allowWithoutLineups);
    const fixture = await this.prisma.fixture.findUnique({ where: { id: fixtureId }, include: { lineups: true, result: true } });
    if (!fixture) {
      throw new NotFoundException('Fixture not found');
    }
    if (fixture.status !== FixtureStatus.SCHEDULED && fixture.status !== FixtureStatus.POSTPONED) {
      throw new ConflictException('This fixture cannot be started');
    }
    if (fixture.phase !== MatchPhase.NOT_STARTED) {
      throw new ConflictException('This fixture has already entered matchday operations');
    }
    if (!allowWithoutLineups) {
      if (fixture.lineups.length === 0) {
        throw new ConflictException('Save the match-day lineups before starting the match, or use Start without lineups.');
      }
      for (const teamId of [fixture.homeTeamId, fixture.awayTeamId]) {
        const teamLineups = fixture.lineups.filter((lineup) => lineup.teamId === teamId);
        if (teamLineups.filter((lineup) => lineup.role === LineupRole.STARTER).length !== 11) {
          throw new ConflictException('Each team must have exactly eleven starters before the match can start');
        }
        if (teamLineups.filter((lineup) => lineup.role === LineupRole.STARTER && lineup.isGoalkeeper).length !== 1) {
          throw new ConflictException('Each team must have exactly one designated starting goalkeeper before the match can start');
        }
      }
    }
    const startedAt = new Date();
    await this.prisma.$transaction(async (transaction) => {
      await transaction.fixture.update({ where: { id: fixtureId }, data: { status: FixtureStatus.IN_PROGRESS, phase: MatchPhase.FIRST_HALF, firstHalfStartedAt: startedAt } });
      if (!fixture.result) {
        await transaction.matchResult.create({ data: { fixtureId, homeGoals: 0, awayGoals: 0 } });
      }
      if (fixture.lineups.length > 0) {
        await transaction.playerMatchStat.createMany({
          data: fixture.lineups.map((lineup) => ({
            fixtureId,
            playerId: lineup.playerId,
            teamId: lineup.teamId,
            appeared: lineup.role === LineupRole.STARTER
          })),
          skipDuplicates: true
        });
      }
      await transaction.auditLog.create({
        data: {
          userId,
          action: allowWithoutLineups ? 'MATCH_STARTED_WITHOUT_LINEUPS' : 'MATCH_STARTED',
          entityType: 'FIXTURE',
          entityId: fixtureId,
          oldValues: { status: fixture.status, phase: fixture.phase },
          newValues: { status: FixtureStatus.IN_PROGRESS, phase: MatchPhase.FIRST_HALF, allowWithoutLineups }
        }
      });
    }, { maxWait: 10000, timeout: 20000 });
    return this.matchday(fixtureId);
  }

  async halfTime(fixtureId: string, userId: string) {
    return this.transitionPhase(fixtureId, userId, MatchPhase.FIRST_HALF, MatchPhase.HALF_TIME, 'MATCH_HALF_TIME', 'The first half has already ended');
  }

  async startSecondHalf(fixtureId: string, userId: string) {
    return this.transitionPhase(fixtureId, userId, MatchPhase.HALF_TIME, MatchPhase.SECOND_HALF, 'SECOND_HALF_STARTED', 'The match is not at half-time');
  }

  async finish(fixtureId: string, userId: string) {
    return this.transitionPhase(fixtureId, userId, MatchPhase.SECOND_HALF, MatchPhase.FULL_TIME, 'MATCH_FULL_TIME', 'The second half must be started before ending the match', FixtureStatus.AWAITING_RESULT);
  }

  async update(fixtureId: string, dto: UpdateFixtureDto, userId: string) {
    const existing = await this.getFixture(fixtureId);
    if (dto.status !== undefined && !scheduleStatuses.includes(dto.status)) {
      throw new BadRequestException('Use the matchday controls to start or finish a fixture');
    }
    if (existing.phase !== MatchPhase.NOT_STARTED) {
      throw new ConflictException('A fixture cannot be rescheduled after matchday operations begin');
    }
    const data: Prisma.FixtureUpdateInput = {};

    if ('matchDate' in dto) {
      data.matchDate = dto.matchDate ? new Date(dto.matchDate) : null;
    }
    if ('kickOffTime' in dto) {
      data.kickOffTime = dto.kickOffTime?.trim() || null;
    }
    if ('venue' in dto) {
      data.venue = dto.venue?.trim() || null;
    }
    if (dto.status !== undefined) {
      data.status = dto.status;
    }
    if (Object.keys(data).length === 0) {
      throw new BadRequestException('At least one fixture field must be provided');
    }
    data.updatedBy = { connect: { id: userId } };

    return this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.fixture.update({
        where: { id: fixtureId },
        data,
        include: fixtureInclude
      });
      await transaction.auditLog.create({
        data: {
          userId,
          action: existing.isPublished ? 'PUBLISHED_FIXTURE_UPDATED' : 'FIXTURE_UPDATED',
          entityType: 'FIXTURE',
          entityId: fixtureId,
          oldValues: existing as unknown as Prisma.InputJsonValue,
          newValues: updated as unknown as Prisma.InputJsonValue
        }
      });
      return updated;
    });
  }

  async publish(fixtureId: string, userId: string) {
    const existing = await this.getFixture(fixtureId);
    if (existing.isPublished) {
      throw new ConflictException('Fixture is already published');
    }
    if (!existing.matchDate || !existing.kickOffTime || !existing.venue?.trim()) {
      throw new BadRequestException('A fixture needs a date, kick-off time, and venue before publication');
    }

    return this.prisma.$transaction(async (transaction) => {
      const published = await transaction.fixture.update({
        where: { id: fixtureId },
        data: { isPublished: true },
        include: fixtureInclude
      });
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'FIXTURE_PUBLISHED',
          entityType: 'FIXTURE',
          entityId: fixtureId,
          oldValues: existing as unknown as Prisma.InputJsonValue,
          newValues: published as unknown as Prisma.InputJsonValue
        }
      });
      return published;
    });
  }

  private async transitionPhase(
    fixtureId: string,
    userId: string,
    expectedPhase: MatchPhase,
    nextPhase: MatchPhase,
    action: string,
    conflictMessage: string,
    nextStatus?: FixtureStatus
  ) {
    const fixture = await this.prisma.fixture.findUnique({ where: { id: fixtureId }, select: { id: true, status: true, phase: true } });
    if (!fixture) {
      throw new NotFoundException('Fixture not found');
    }
    if (fixture.status !== FixtureStatus.IN_PROGRESS || fixture.phase !== expectedPhase) {
      throw new ConflictException(conflictMessage);
    }
    const changedAt = new Date();
    const data: Prisma.FixtureUpdateInput = { phase: nextPhase };
    if (nextStatus) data.status = nextStatus;
    if (nextPhase === MatchPhase.HALF_TIME) data.halfTimeAt = changedAt;
    if (nextPhase === MatchPhase.SECOND_HALF) data.secondHalfStartedAt = changedAt;
    if (nextPhase === MatchPhase.FULL_TIME) data.fullTimeAt = changedAt;
    await this.prisma.$transaction(async (transaction) => {
      await transaction.fixture.update({ where: { id: fixtureId }, data });
      if (nextPhase === MatchPhase.FULL_TIME) {
        await this.playerStatisticsService.rebuildAutomaticMinutes(transaction, fixtureId, MATCH_TOTAL_MINUTES);
      }
      await transaction.auditLog.create({
        data: {
          userId,
          action,
          entityType: 'FIXTURE',
          entityId: fixtureId,
          oldValues: { status: fixture.status, phase: fixture.phase },
          newValues: { status: nextStatus ?? fixture.status, phase: nextPhase }
        }
      });
    }, { maxWait: 10000, timeout: 20000 });
    return this.matchday(fixtureId);
  }

  private async getFixture(fixtureId: string) {
    const fixture = await this.prisma.fixture.findUnique({
      where: { id: fixtureId },
      include: {
        ...fixtureInclude,
        competition: true,
        result: true
      }
    });
    if (!fixture) {
      throw new NotFoundException('Fixture not found');
    }
    return fixture;
  }

  private async ensureCompetition(competitionId: string): Promise<void> {
    const competition = await this.prisma.competition.findUnique({ where: { id: competitionId } });
    if (!competition) {
      throw new NotFoundException('Competition not found');
    }
  }
}
