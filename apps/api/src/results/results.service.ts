import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { MatchPhase, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { ApproveResultDto } from './dto/approve-result.dto';
import { CorrectResultDto } from './dto/correct-result.dto';
import { CreateResultDto } from './dto/create-result.dto';
import { ForfeitMatchDto } from './dto/forfeit-match.dto';
import { RejectResultDto } from './dto/reject-result.dto';
import { SubmitResultDto } from './dto/submit-result.dto';
import { UpdateResultDto } from './dto/update-result.dto';
import { PlayerStatisticsService } from '../players/player-statistics.service';
import { administratorRoles } from '../auth/roles.constants';

const resultInclude = {
  fixture: {
    include: {
      homeTeam: true,
      awayTeam: true,
      competition: true
    }
  },
  submittedBy: true,
  approvedBy: true,
  forfeitedTeam: true
} as const;

type ResultSnapshot = Prisma.InputJsonObject;

@Injectable()
export class ResultsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly playerStatisticsService: PlayerStatisticsService
  ) {}

  async create(fixtureId: string, dto: CreateResultDto, userId: string) {
    const fixture = await this.prisma.fixture.findUnique({ where: { id: fixtureId }, include: { result: true } });
    if (!fixture) {
      throw new NotFoundException('Fixture not found');
    }
    if (fixture.status === 'CANCELLED') {
      throw new ConflictException('A result cannot be entered for a cancelled fixture');
    }
    if (fixture.phase !== MatchPhase.FULL_TIME) {
      throw new ConflictException('The official result can only be entered after the match reaches full-time');
    }
    if (fixture.result) {
      throw new ConflictException('This fixture already has a result record');
    }
    const referee = dto.referee?.trim() || null;

    return this.prisma.$transaction(async (transaction) => {
      const result = await transaction.matchResult.create({
        data: {
          fixtureId,
          homeGoals: dto.homeGoals,
          awayGoals: dto.awayGoals,
          referee,
          assistantReferees: dto.assistantReferees?.trim() || null,
          remarks: dto.remarks?.trim() || null
        },
        include: resultInclude
      });
      const newData = this.snapshot(result);
      await this.recordHistory(transaction, result.id, 'CREATED', null, newData, userId);
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'RESULT_CREATED',
          entityType: 'MATCH_RESULT',
          entityId: result.id,
          newValues: newData
        }
      });
      return result;
    });
  }

  async update(resultId: string, dto: UpdateResultDto, userId: string) {
    const existing = await this.getResult(resultId);
    if (existing.fixture.phase !== MatchPhase.FULL_TIME) {
      throw new ConflictException('The official result can only be edited after the match reaches full-time');
    }
    if (existing.status === 'APPROVED') {
      throw new ConflictException('Approved results require the correction workflow');
    }
    if (existing.status === 'SUBMITTED') {
      throw new ConflictException('Submitted results cannot be edited until an administrator reviews them');
    }

    const data: Prisma.MatchResultUpdateInput = {};
    if ('homeGoals' in dto) data.homeGoals = dto.homeGoals ?? null;
    if ('awayGoals' in dto) data.awayGoals = dto.awayGoals ?? null;
    if ('referee' in dto) data.referee = dto.referee?.trim() || null;
    if ('assistantReferees' in dto) data.assistantReferees = dto.assistantReferees?.trim() || null;
    if ('remarks' in dto) data.remarks = dto.remarks?.trim() || null;
    if (Object.keys(data).length === 0) {
      throw new BadRequestException('At least one result field must be provided');
    }

    return this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.matchResult.update({
        where: { id: resultId },
        data,
        include: resultInclude
      });
      const previousData = this.snapshot(existing);
      const newData = this.snapshot(updated);
      await this.recordHistory(transaction, resultId, 'UPDATED', previousData, newData, userId);
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'RESULT_UPDATED',
          entityType: 'MATCH_RESULT',
          entityId: resultId,
          oldValues: previousData,
          newValues: newData
        }
      });
      return updated;
    });
  }

  async submit(resultId: string, userId: string, userRoles: string[] = [], dto?: SubmitResultDto) {
    const existing = await this.getResult(resultId);
    if (!['NOT_SUBMITTED', 'REJECTED'].includes(existing.status)) {
      throw new ConflictException('Only new or rejected results can be submitted');
    }
    if (existing.fixture.phase !== MatchPhase.FULL_TIME) {
      throw new ConflictException('The match must reach full-time before the result can be submitted');
    }
    if (existing.fixture.status === 'CANCELLED') {
      throw new ConflictException('A result cannot be submitted for a cancelled fixture');
    }
    this.ensureResultComplete(existing);

    const allowIncompleteStats = Boolean(dto?.allowIncompleteStats);
    const overrideReason = dto?.overrideReason?.trim() || undefined;
    if (allowIncompleteStats) {
      const isAdmin = userRoles.some((role) => (administratorRoles as readonly string[]).includes(role));
      if (!isAdmin) {
        throw new BadRequestException('Only administrators can submit results with incomplete lineups or player statistics');
      }
      if (!overrideReason || overrideReason.length < 2) {
        throw new BadRequestException('Provide an override reason (at least 2 characters) when submitting with incomplete stats');
      }
    } else {
      await this.playerStatisticsService.ensureComplete(existing.id, existing.homeGoals, existing.awayGoals);
    }

    return this.prisma.$transaction(async (transaction) => {
      const submitted = await transaction.matchResult.update({
        where: { id: resultId },
        data: {
          status: 'SUBMITTED',
          submittedById: userId,
          submittedAt: new Date(),
          approvedById: null,
          approvedAt: null,
          ...(allowIncompleteStats ? { statsOverrideReason: overrideReason, statsOverriddenById: userId } : {})
        },
        include: resultInclude
      });
      await transaction.fixture.update({ where: { id: existing.fixtureId }, data: { status: 'AWAITING_RESULT' } });
      const previousData = this.snapshot(existing);
      const newData = this.snapshot(submitted);
      await this.recordHistory(transaction, resultId, allowIncompleteStats ? 'SUBMITTED_WITH_OVERRIDE' : 'SUBMITTED', previousData, newData, userId, overrideReason);
      await transaction.auditLog.create({
        data: {
          userId,
          action: allowIncompleteStats ? 'RESULT_SUBMITTED_WITH_OVERRIDE' : 'RESULT_SUBMITTED',
          entityType: 'MATCH_RESULT',
          entityId: resultId,
          reason: overrideReason,
          oldValues: previousData,
          newValues: newData
        }
      });
      return submitted;
    });
  }

  async approve(resultId: string, userId: string, dto?: ApproveResultDto) {
    const existing = await this.getResult(resultId);
    if (existing.status !== 'SUBMITTED') {
      throw new ConflictException('Only submitted results can be approved');
    }
    this.ensureResultComplete(existing);

    const overrideIncompleteStats = Boolean(dto?.overrideIncompleteStats);
    const overrideReason = dto?.overrideReason?.trim() || undefined;
    let usedOverride = false;
    try {
      await this.playerStatisticsService.ensureComplete(existing.id, existing.homeGoals, existing.awayGoals);
    } catch (error) {
      if (!(error instanceof BadRequestException) || !overrideIncompleteStats) {
        throw error;
      }
      if (!overrideReason || overrideReason.length < 2) {
        throw new BadRequestException('Provide an override reason (at least 2 characters) to approve with incomplete lineups or player statistics');
      }
      usedOverride = true;
    }

    return this.prisma.$transaction(async (transaction) => {
      const approved = await transaction.matchResult.update({
        where: { id: resultId },
        data: {
          status: 'APPROVED',
          approvedById: userId,
          approvedAt: new Date(),
          ...(usedOverride ? { statsOverrideReason: overrideReason, statsOverriddenById: userId } : {})
        },
        include: resultInclude
      });
      await transaction.fixture.update({ where: { id: existing.fixtureId }, data: { status: 'COMPLETED' } });
      await this.playerStatisticsService.confirmMotm(transaction, existing.fixtureId, userId, usedOverride);
      const previousData = this.snapshot(existing);
      const newData = this.snapshot(approved);
      await this.recordHistory(transaction, resultId, usedOverride ? 'APPROVED_WITH_OVERRIDE' : 'APPROVED', previousData, newData, userId, usedOverride ? overrideReason : undefined);
      await transaction.auditLog.create({
        data: {
          userId,
          action: usedOverride ? 'RESULT_APPROVED_WITH_OVERRIDE' : 'RESULT_APPROVED',
          entityType: 'MATCH_RESULT',
          entityId: resultId,
          reason: usedOverride ? overrideReason : undefined,
          oldValues: previousData,
          newValues: newData
        }
      });
      return approved;
    }, { maxWait: 10000, timeout: 20000 });
  }

  async reject(resultId: string, dto: RejectResultDto, userId: string) {
    const existing = await this.getResult(resultId);
    if (existing.status !== 'SUBMITTED') {
      throw new ConflictException('Only submitted results can be rejected');
    }
    const reason = dto.reason.trim();
    if (reason.length < 2) {
      throw new BadRequestException('A rejection reason must contain at least 2 characters');
    }

    return this.prisma.$transaction(async (transaction) => {
      const rejected = await transaction.matchResult.update({
        where: { id: resultId },
        data: { status: 'REJECTED', approvedById: null, approvedAt: null },
        include: resultInclude
      });
      const previousData = this.snapshot(existing);
      const newData = this.snapshot(rejected);
      await this.recordHistory(transaction, resultId, 'REJECTED', previousData, newData, userId, reason);
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'RESULT_REJECTED',
          entityType: 'MATCH_RESULT',
          entityId: resultId,
          reason,
          oldValues: previousData,
          newValues: newData
        }
      });
      return rejected;
    });
  }

  async correct(resultId: string, dto: CorrectResultDto, userId: string) {
    const existing = await this.getResult(resultId);
    if (existing.status !== 'APPROVED') {
      throw new ConflictException('Only approved results can use the correction workflow');
    }
    const referee = dto.referee?.trim() || null;
    const reason = dto.reason.trim();
    if (reason.length < 2) {
      throw new BadRequestException('A correction reason must contain at least 2 characters');
    }

    return this.prisma.$transaction(async (transaction) => {
      const corrected = await transaction.matchResult.update({
        where: { id: resultId },
        data: {
          homeGoals: dto.homeGoals,
          awayGoals: dto.awayGoals,
          referee,
          assistantReferees: dto.assistantReferees?.trim() || null,
          remarks: dto.remarks?.trim() || null,
          status: 'APPROVED',
          isForfeit: false,
          forfeitedTeamId: null,
          forfeitReason: null,
          approvedById: userId,
          approvedAt: new Date()
        },
        include: resultInclude
      });
      const previousData = this.snapshot(existing);
      const newData = this.snapshot(corrected);
      await this.recordHistory(transaction, resultId, 'CORRECTED', previousData, newData, userId, reason);
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'RESULT_CORRECTED',
          entityType: 'MATCH_RESULT',
          entityId: resultId,
          reason,
          oldValues: previousData,
          newValues: newData
        }
      });
      return corrected;
    });
  }

  async forfeit(fixtureId: string, dto: ForfeitMatchDto, userId: string) {
    const fixture = await this.prisma.fixture.findUnique({
      where: { id: fixtureId },
      include: { homeTeam: true, awayTeam: true, result: true }
    });
    if (!fixture) {
      throw new NotFoundException('Fixture not found');
    }
    if (fixture.status === 'COMPLETED' || fixture.status === 'CANCELLED' || fixture.result?.status === 'APPROVED') {
      throw new ConflictException('A forfeit cannot be recorded after the fixture has been completed or cancelled');
    }
    const forfeitedTeamId = dto.forfeitedTeamId.trim();
    if (forfeitedTeamId !== fixture.homeTeamId && forfeitedTeamId !== fixture.awayTeamId) {
      throw new BadRequestException('Selected forfeiting team does not belong to this fixture');
    }
    const reason = dto.reason.trim();
    if (reason.length < 2) {
      throw new BadRequestException('A forfeit reason must contain at least 2 characters');
    }
    const homeGoals = forfeitedTeamId === fixture.awayTeamId ? 3 : 0;
    const awayGoals = forfeitedTeamId === fixture.homeTeamId ? 3 : 0;
    const now = new Date();
    const existingResult = fixture.result;
    const previousData = existingResult ? this.snapshot(existingResult) : null;

    return this.prisma.$transaction(async (transaction) => {
      await transaction.fixture.update({
        where: { id: fixtureId },
        data: {
          status: 'COMPLETED',
          phase: MatchPhase.FULL_TIME,
          fullTimeAt: fixture.fullTimeAt ?? now
        }
      });
      const forfeited = await transaction.matchResult.upsert({
        where: { fixtureId },
        create: {
          fixtureId,
          homeGoals,
          awayGoals,
          status: 'APPROVED',
          isForfeit: true,
          forfeitedTeamId,
          forfeitReason: reason,
          submittedById: userId,
          submittedAt: now,
          approvedById: userId,
          approvedAt: now
        },
        update: {
          homeGoals,
          awayGoals,
          status: 'APPROVED',
          isForfeit: true,
          forfeitedTeamId,
          forfeitReason: reason,
          submittedById: existingResult?.submittedById ?? userId,
          submittedAt: existingResult?.submittedAt ?? now,
          approvedById: userId,
          approvedAt: now
        },
        include: resultInclude
      });
      const newData = this.snapshot(forfeited);
      await this.recordHistory(transaction, forfeited.id, 'FORFEITED', previousData, newData, userId, reason);
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'MATCH_FORFEITED',
          entityType: 'MATCH_RESULT',
          entityId: forfeited.id,
          reason,
          oldValues: previousData ?? undefined,
          newValues: newData
        }
      });
      return forfeited;
    }, { maxWait: 10000, timeout: 20000 });
  }

  async history(resultId: string) {
    await this.getResult(resultId);
    return this.prisma.resultHistory.findMany({
      where: { matchResultId: resultId },
      include: { performedBy: { select: { id: true, username: true, fullName: true } } },
      orderBy: { performedAt: 'asc' }
    });
  }

  private async getResult(resultId: string) {
    const result = await this.prisma.matchResult.findUnique({ where: { id: resultId }, include: resultInclude });
    if (!result) {
      throw new NotFoundException('Result not found');
    }
    return result;
  }

  private ensureResultComplete(result: { homeGoals: number | null; awayGoals: number | null }): void {
    if (result.homeGoals === null || result.awayGoals === null) {
      throw new BadRequestException('Home goals and away goals are required before submission');
    }
  }

  private snapshot(result: {
    homeGoals: number | null;
    awayGoals: number | null;
    referee: string | null;
    assistantReferees: string | null;
    remarks: string | null;
    status: string;
    isForfeit?: boolean;
    forfeitedTeamId?: string | null;
    forfeitReason?: string | null;
  }): ResultSnapshot {
    return {
      homeGoals: result.homeGoals,
      awayGoals: result.awayGoals,
      referee: result.referee,
      assistantReferees: result.assistantReferees,
      remarks: result.remarks,
      status: result.status,
      isForfeit: result.isForfeit ?? false,
      forfeitedTeamId: result.forfeitedTeamId ?? null,
      forfeitReason: result.forfeitReason ?? null
    };
  }

  private async recordHistory(
    transaction: Prisma.TransactionClient,
    resultId: string,
    action: string,
    previousData: ResultSnapshot | null,
    newData: ResultSnapshot,
    userId: string,
    reason?: string
  ): Promise<void> {
    await transaction.resultHistory.create({
      data: {
        matchResultId: resultId,
        action,
        previousData: previousData ?? undefined,
        newData,
        reason,
        performedById: userId
      }
    });
  }
}
