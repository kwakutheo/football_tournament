import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { CorrectBallotDto } from './dto/correct-ballot.dto';
import { SetBallotAssignmentsDto } from './dto/set-ballot-assignments.dto';
import { validateAssignmentValues } from './ballot.rules';

@Injectable()
export class BallotsService {
  constructor(private readonly prisma: PrismaService) {}

  async findByCompetition(competitionId: string) {
    await this.ensureCompetition(competitionId);
    return this.prisma.ballot.findUnique({
      where: { competitionId },
      include: {
        assignments: {
          include: { team: true },
          orderBy: { drawnNumber: 'asc' }
        }
      }
    });
  }

  async create(competitionId: string, userId: string) {
    await this.ensureCompetition(competitionId);
    const existing = await this.prisma.ballot.findUnique({ where: { competitionId } });
    if (existing) {
      throw new ConflictException('This competition already has a ballot');
    }

    return this.prisma.$transaction(async (transaction) => {
      const ballot = await transaction.ballot.create({
        data: {
          competitionId,
          ballotDate: new Date(),
          recordedById: userId
        },
        include: { assignments: true }
      });
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'BALLOT_CREATED',
          entityType: 'BALLOT',
          entityId: ballot.id,
          newValues: ballot as unknown as Prisma.InputJsonValue
        }
      });
      return ballot;
    });
  }

  async setAssignments(ballotId: string, dto: SetBallotAssignmentsDto, userId: string) {
    const ballot = await this.getBallot(ballotId);
    if (ballot.status === 'CONFIRMED') {
      throw new ConflictException('Confirmed ballots are locked; use the correction workflow');
    }
    validateAssignmentValues(dto.assignments);
    await this.ensureTeamsBelongToCompetition(ballot.competitionId, dto.assignments.map(({ teamId }) => teamId));

    return this.prisma.$transaction(async (transaction) => {
      const previousData = ballot.assignments.map(({ teamId, drawnNumber }) => ({ teamId, drawnNumber }));
      await transaction.ballotAssignment.deleteMany({ where: { ballotId } });
      await transaction.ballotAssignment.createMany({
        data: dto.assignments.map(({ teamId, drawnNumber }) => ({ ballotId, teamId, drawnNumber }))
      });
      const updated = await transaction.ballot.findUniqueOrThrow({
        where: { id: ballotId },
        include: { assignments: { include: { team: true }, orderBy: { drawnNumber: 'asc' } } }
      });
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'BALLOT_ASSIGNMENTS_UPDATED',
          entityType: 'BALLOT',
          entityId: ballotId,
          oldValues: previousData,
          newValues: dto.assignments.map(({ teamId, drawnNumber }) => ({ teamId, drawnNumber })) as Prisma.InputJsonValue
        }
      });
      return updated;
    });
  }

  async confirm(ballotId: string, userId: string) {
    const ballot = await this.getBallot(ballotId);
    if (ballot.status === 'CONFIRMED') {
      throw new ConflictException('Ballot is already confirmed');
    }

    const teams = await this.prisma.team.findMany({ where: { competitionId: ballot.competitionId } });
    if (teams.length !== 4) {
      throw new BadRequestException('Exactly four teams are required before confirming a ballot');
    }
    validateAssignmentValues(ballot.assignments, true);
    const teamIds = new Set(teams.map(({ id }) => id));
    if (ballot.assignments.some(({ teamId }) => !teamIds.has(teamId))) {
      throw new BadRequestException('Every participating team must have a ballot assignment');
    }

    return this.prisma.$transaction(async (transaction) => {
      const confirmed = await transaction.ballot.update({
        where: { id: ballotId },
        data: {
          status: 'CONFIRMED',
          confirmedById: userId,
          confirmedAt: new Date()
        },
        include: { assignments: { include: { team: true }, orderBy: { drawnNumber: 'asc' } } }
      });

      for (const assignment of ballot.assignments) {
        await transaction.team.update({
          where: { id: assignment.teamId },
          data: { teamNumber: assignment.drawnNumber }
        });
      }

      await transaction.auditLog.create({
        data: {
          userId,
          action: 'BALLOT_CONFIRMED',
          entityType: 'BALLOT',
          entityId: ballotId,
          newValues: confirmed as unknown as Prisma.InputJsonValue
        }
      });
      return confirmed;
    });
  }

  async correct(ballotId: string, dto: CorrectBallotDto, userId: string) {
    const ballot = await this.getBallot(ballotId);
    if (ballot.status !== 'CONFIRMED') {
      throw new ConflictException('Only a confirmed ballot can use the correction workflow');
    }
    const fixtureCount = await this.prisma.fixture.count({ where: { competitionId: ballot.competitionId } });
    if (fixtureCount > 0) {
      throw new ConflictException('A ballot cannot be corrected after fixtures have been generated');
    }
    const reason = dto.reason.trim();
    if (reason.length < 2) {
      throw new BadRequestException('A ballot correction reason must contain at least 2 characters');
    }
    validateAssignmentValues(dto.assignments, true);
    await this.ensureTeamsBelongToCompetition(ballot.competitionId, dto.assignments.map(({ teamId }) => teamId));

    return this.prisma.$transaction(async (transaction) => {
      const previousData = ballot.assignments.map(({ teamId, drawnNumber }) => ({ teamId, drawnNumber }));
      await transaction.ballotAssignment.deleteMany({ where: { ballotId } });
      await transaction.ballotAssignment.createMany({
        data: dto.assignments.map(({ teamId, drawnNumber }) => ({ ballotId, teamId, drawnNumber }))
      });
      for (const assignment of dto.assignments) {
        await transaction.team.update({
          where: { id: assignment.teamId },
          data: { teamNumber: assignment.drawnNumber }
        });
      }
      const corrected = await transaction.ballot.findUniqueOrThrow({
        where: { id: ballotId },
        include: { assignments: { include: { team: true }, orderBy: { drawnNumber: 'asc' } } }
      });
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'BALLOT_CORRECTED',
          entityType: 'BALLOT',
          entityId: ballotId,
          reason,
          oldValues: previousData,
          newValues: dto.assignments.map(({ teamId, drawnNumber }) => ({ teamId, drawnNumber })) as Prisma.InputJsonValue
        }
      });
      return corrected;
    });
  }

  private async getBallot(ballotId: string) {
    const ballot = await this.prisma.ballot.findUnique({
      where: { id: ballotId },
      include: { assignments: true }
    });
    if (!ballot) {
      throw new NotFoundException('Ballot not found');
    }
    return ballot;
  }

  private async ensureCompetition(competitionId: string): Promise<void> {
    const competition = await this.prisma.competition.findUnique({ where: { id: competitionId } });
    if (!competition) {
      throw new NotFoundException('Competition not found');
    }
  }

  private async ensureTeamsBelongToCompetition(competitionId: string, teamIds: string[]): Promise<void> {
    const teams = await this.prisma.team.findMany({
      where: { competitionId, id: { in: teamIds } },
      select: { id: true }
    });
    if (teams.length !== new Set(teamIds).size) {
      throw new BadRequestException('Every ballot team must belong to the selected competition');
    }
  }
}
