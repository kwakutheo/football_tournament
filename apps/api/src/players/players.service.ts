import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { BulkCreatePlayersDto } from './dto/bulk-create-players.dto';
import { CreatePlayerDto } from './dto/create-player.dto';
import { DecideAwardDto } from './dto/decide-award.dto';
import { RegisterPlayerDto } from './dto/register-player.dto';
import { UpdatePlayerRegistrationDto } from './dto/update-player-registration.dto';
import { ensureOutsidePlayerLimit, ensureSameSuburb } from './player.rules';

const registrationInclude = {
  player: true,
  team: true,
  competition: true,
  registeredBy: { select: { id: true, username: true, fullName: true } }
} as const;

function normalizePlayerName(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

@Injectable()
export class PlayersService {
  constructor(private readonly prisma: PrismaService) {}

  async findByCompetition(competitionId: string) {
    await this.ensureCompetition(competitionId);
    return this.prisma.playerRegistration.findMany({
      where: { competitionId },
      include: registrationInclude,
      orderBy: [{ team: { name: 'asc' } }, { player: { fullName: 'asc' } }]
    });
  }

  async createAndRegister(teamId: string, dto: CreatePlayerDto, userId: string) {
    const fullName = dto.fullName.trim();
    if (fullName.length < 2) {
      throw new BadRequestException('Player name must contain at least 2 characters');
    }
    return this.prisma.$transaction(async (transaction) => {
      const team = await this.getTeam(transaction, teamId);
      const player = await transaction.player.create({
        data: {
          fullName,
          isOutsideOtwetiri: dto.isOutsideOtwetiri
        }
      });
      return this.registerInTransaction(transaction, team, player.id, userId);
    });
  }

  async registerExisting(teamId: string, dto: RegisterPlayerDto, userId: string) {
    return this.prisma.$transaction(async (transaction) => {
      const team = await this.getTeam(transaction, teamId);
      const player = await transaction.player.findUnique({ where: { id: dto.playerId } });
      if (!player) {
        throw new NotFoundException('Player not found');
      }
      return this.registerInTransaction(transaction, team, player.id, userId);
    });
  }

  async bulkCreateAndRegister(competitionId: string, dto: BulkCreatePlayersDto, userId: string) {
    const rows = dto.players.map((row) => ({
      teamId: row.teamId,
      fullName: row.fullName.trim().replace(/\s+/g, ' '),
      isOutsideOtwetiri: row.isOutsideOtwetiri
    }));
    const names = new Set<string>();
    for (const [index, row] of rows.entries()) {
      if (row.fullName.length < 2) {
        throw new BadRequestException(`Player ${index + 1} name must contain at least 2 characters`);
      }
      const normalizedName = normalizePlayerName(row.fullName);
      if (names.has(normalizedName)) {
        throw new ConflictException(`Player ${index + 1} duplicates another player in this submission`);
      }
      names.add(normalizedName);
    }

    return this.prisma.$transaction(async (transaction) => {
      const competition = await transaction.competition.findUnique({ where: { id: competitionId } });
      if (!competition) {
        throw new NotFoundException('Competition not found');
      }

      const teamIds = [...new Set(rows.map((row) => row.teamId))];
      const teams = await transaction.team.findMany({
        where: { competitionId, id: { in: teamIds } }
      });
      if (teams.length !== teamIds.length) {
        throw new BadRequestException('Every selected team must belong to the selected competition');
      }

      const existingRegistrations = await transaction.playerRegistration.findMany({
        where: { competitionId },
        include: { player: true }
      });
      const existingNames = new Set(existingRegistrations.map((registration) => normalizePlayerName(registration.player.fullName)));
      const duplicateExistingName = rows.find((row) => existingNames.has(normalizePlayerName(row.fullName)));
      if (duplicateExistingName) {
        throw new ConflictException(`${duplicateExistingName.fullName} is already registered in this competition; use the existing-player option instead`);
      }

      const outsideCounts = new Map<string, number>();
      for (const teamId of teamIds) {
        outsideCounts.set(teamId, await transaction.playerRegistration.count({
          where: { teamId, competitionId, status: 'ACTIVE', player: { isOutsideOtwetiri: true } }
        }));
      }
      for (const row of rows) {
        const currentCount = outsideCounts.get(row.teamId) ?? 0;
        if (row.isOutsideOtwetiri && currentCount >= 3) {
          const team = teams.find((item) => item.id === row.teamId);
          throw new ConflictException(`${team?.name ?? 'This team'} can register a maximum of three outside-Otwetiri players`);
        }
        if (row.isOutsideOtwetiri) outsideCounts.set(row.teamId, currentCount + 1);
      }

      const createdPlayers = await transaction.player.createManyAndReturn({
        data: rows.map((row) => ({
          fullName: row.fullName,
          isOutsideOtwetiri: row.isOutsideOtwetiri
        })),
        select: { id: true, fullName: true }
      });
      const playersByName = new Map(createdPlayers.map((player) => [normalizePlayerName(player.fullName), player]));
      const registrationData = rows.map((row) => ({
        playerId: playersByName.get(normalizePlayerName(row.fullName))!.id,
        teamId: row.teamId,
        competitionId,
        registeredById: userId
      }));
      const registrationDataByPlayerId = new Map(registrationData.map((registration) => [registration.playerId, registration]));
      const createdRegistrations = await transaction.playerRegistration.createManyAndReturn({
        data: registrationData,
        select: { id: true, playerId: true }
      });
      await transaction.auditLog.createMany({
        data: createdRegistrations.map((registration) => ({
          userId,
          action: 'PLAYER_REGISTERED',
          entityType: 'PLAYER_REGISTRATION',
          entityId: registration.id,
          newValues: {
            playerId: registration.playerId,
            teamId: registrationDataByPlayerId.get(registration.playerId)!.teamId,
            competitionId
          }
        }))
      });

      const registrationsById = new Map((await transaction.playerRegistration.findMany({
        where: { id: { in: createdRegistrations.map((registration) => registration.id) } },
        include: registrationInclude
      })).map((registration) => [registration.id, registration]));
      return createdRegistrations.map((registration) => registrationsById.get(registration.id)!);
    }, { maxWait: 10_000, timeout: 30_000 });
  }

  async updateRegistration(registrationId: string, dto: UpdatePlayerRegistrationDto, userId: string) {
    return this.prisma.$transaction(async (transaction) => {
      const existing = await transaction.playerRegistration.findUnique({
        where: { id: registrationId },
        include: { player: true, team: true }
      });
      if (!existing) {
        throw new NotFoundException('Player registration not found');
      }

      const fullName = dto.fullName === undefined
        ? existing.player.fullName
        : dto.fullName.trim().replace(/\s+/g, ' ');
      if (fullName.length < 2) {
        throw new BadRequestException('Player name must contain at least 2 characters');
      }

      const targetStatus = dto.status ?? existing.status;
      const targetTeamId = dto.teamId ?? existing.teamId;
      const targetIsOutsideOtwetiri = dto.isOutsideOtwetiri ?? existing.player.isOutsideOtwetiri;
      const nameChanged = fullName !== existing.player.fullName;
      const teamChanged = targetTeamId !== existing.teamId;
      const outsideStatusChanged = targetIsOutsideOtwetiri !== existing.player.isOutsideOtwetiri;
      const statusChanged = targetStatus !== existing.status;
      if (!nameChanged && !teamChanged && !outsideStatusChanged && !statusChanged) {
        return existing;
      }

      const targetTeam = targetTeamId === existing.teamId
        ? existing.team
        : await transaction.team.findUnique({ where: { id: targetTeamId } });
      if (!targetTeam || targetTeam.competitionId !== existing.competitionId) {
        throw new BadRequestException('The selected team must belong to this competition');
      }

      const competitionRegistrations = await transaction.playerRegistration.findMany({
        where: { competitionId: existing.competitionId, id: { not: registrationId } },
        include: { player: true }
      });
      const duplicateName = competitionRegistrations.find(
        (registration) => normalizePlayerName(registration.player.fullName) === normalizePlayerName(fullName)
      );
      if (duplicateName) {
        throw new ConflictException(`${fullName} is already registered in this competition`);
      }

      const activeRegistrations = await transaction.playerRegistration.findMany({
        where: { playerId: existing.playerId, id: { not: registrationId }, status: 'ACTIVE' },
        include: { team: { select: { id: true, suburbName: true } } }
      });
      if (targetStatus === 'ACTIVE') {
        try {
          ensureSameSuburb(targetTeam.suburbName, activeRegistrations.map((registration) => registration.team));
          const activeAssignments = [
            { registrationId, teamId: targetTeam.id },
            ...activeRegistrations.map((registration) => ({ registrationId: registration.id, teamId: registration.team.id }))
          ];
          for (const assignment of activeAssignments) {
            const outsideCount = await transaction.playerRegistration.count({
              where: {
                teamId: assignment.teamId,
                status: 'ACTIVE',
                id: { not: assignment.registrationId },
                player: { isOutsideOtwetiri: true }
              }
            });
            ensureOutsidePlayerLimit(targetIsOutsideOtwetiri, outsideCount);
          }
        } catch (error) {
          throw new ConflictException(error instanceof Error ? error.message : 'Player eligibility rules failed');
        }
      }

      if (nameChanged || outsideStatusChanged) {
        await transaction.player.update({
          where: { id: existing.playerId },
          data: { fullName, isOutsideOtwetiri: targetIsOutsideOtwetiri }
        });
      }

      const updated = await transaction.playerRegistration.update({
        where: { id: registrationId },
        data: { status: targetStatus, teamId: targetTeam.id },
        include: registrationInclude
      });
      await transaction.auditLog.create({
        data: {
          userId,
          action: nameChanged || teamChanged || outsideStatusChanged
            ? 'PLAYER_REGISTRATION_UPDATED'
            : targetStatus === 'ACTIVE' ? 'PLAYER_REGISTERED' : 'PLAYER_REGISTRATION_DEACTIVATED',
          entityType: 'PLAYER_REGISTRATION',
          entityId: registrationId,
          oldValues: {
            fullName: existing.player.fullName,
            isOutsideOtwetiri: existing.player.isOutsideOtwetiri,
            teamId: existing.teamId,
            status: existing.status
          },
          newValues: {
            fullName,
            isOutsideOtwetiri: targetIsOutsideOtwetiri,
            teamId: targetTeam.id,
            status: updated.status
          }
        }
      });
      return updated;
    });
  }

  async findOne(playerId: string) {
    const player = await this.prisma.player.findUnique({
      where: { id: playerId },
      include: {
        registrations: {
          include: { team: true, competition: true },
          orderBy: { createdAt: 'asc' }
        },
        matchStats: {
          include: {
            team: true,
            fixture: { include: { competition: true, result: true, motmAward: true } }
          },
          orderBy: { createdAt: 'desc' }
        },
        motmAwards: {
          where: { status: 'CONFIRMED' },
          include: { fixture: { include: { competition: true } }, history: true },
          orderBy: { createdAt: 'desc' }
        },
        tournamentAwards: {
          include: { competition: true, decidedBy: { select: { username: true, fullName: true } } },
          orderBy: { decidedAt: 'desc' }
        }
      }
    });
    if (!player) {
      throw new NotFoundException('Player not found');
    }
    return player;
  }

  async awardsByCompetition(competitionId: string) {
    await this.ensureCompetition(competitionId);
    return this.prisma.tournamentAward.findMany({
      where: { competitionId },
      include: { player: true, decidedBy: { select: { username: true, fullName: true } } },
      orderBy: { awardType: 'asc' }
    });
  }

  async decideAward(competitionId: string, dto: DecideAwardDto, userId: string) {
    await this.ensureCompetition(competitionId);
    const decisionReason = dto.decisionReason.trim();
    if (decisionReason.length < 2) {
      throw new BadRequestException('The award decision reason must contain at least 2 characters');
    }
    const registration = await this.prisma.playerRegistration.findFirst({
      where: { competitionId, playerId: dto.playerId },
      include: { player: true }
    });
    if (!registration) {
      throw new ConflictException('The selected player is not registered in this competition');
    }

    return this.prisma.$transaction(async (transaction) => {
      const award = await transaction.tournamentAward.upsert({
        where: { competitionId_awardType: { competitionId, awardType: dto.awardType } },
        create: {
          competitionId,
          playerId: dto.playerId,
          awardType: dto.awardType,
          decisionReason,
          decidedById: userId
        },
        update: {
          playerId: dto.playerId,
          decisionReason,
          decidedById: userId,
          decidedAt: new Date()
        },
        include: { player: true, decidedBy: { select: { username: true, fullName: true } } }
      });
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'TOURNAMENT_AWARD_DECIDED',
          entityType: 'TOURNAMENT_AWARD',
          entityId: award.id,
          newValues: {
            competitionId,
            playerId: dto.playerId,
            awardType: dto.awardType,
            decisionReason
          }
        }
      });
      return award;
    });
  }

  private async registerInTransaction(
    transaction: Prisma.TransactionClient,
    team: { id: string; competitionId: string; suburbName: string },
    playerId: string,
    userId: string
  ) {
    const player = await transaction.player.findUnique({ where: { id: playerId } });
    if (!player) {
      throw new NotFoundException('Player not found');
    }

    const existing = await transaction.playerRegistration.findUnique({
      where: { playerId_competitionId: { playerId, competitionId: team.competitionId } }
    });
    if (existing?.status === 'ACTIVE') {
      throw new ConflictException('This player is already registered in the competition');
    }

    const activeRegistrations = await transaction.playerRegistration.findMany({
      where: { playerId, id: existing ? { not: existing.id } : undefined },
      include: { team: { select: { suburbName: true } } }
    });
    try {
      ensureSameSuburb(team.suburbName, activeRegistrations.map((registration) => registration.team));
      const outsideCount = await transaction.playerRegistration.count({
        where: {
          teamId: team.id,
          status: 'ACTIVE',
          player: { isOutsideOtwetiri: true }
        }
      });
      ensureOutsidePlayerLimit(player.isOutsideOtwetiri, outsideCount);
    } catch (error) {
      throw new ConflictException(error instanceof Error ? error.message : 'Player eligibility rules failed');
    }

    const registration = existing
      ? await transaction.playerRegistration.update({
          where: { id: existing.id },
          data: { teamId: team.id, status: 'ACTIVE', registeredById: userId },
          include: registrationInclude
        })
      : await transaction.playerRegistration.create({
          data: {
            playerId,
            teamId: team.id,
            competitionId: team.competitionId,
            registeredById: userId
          },
          include: registrationInclude
        });

    await transaction.auditLog.create({
      data: {
        userId,
        action: 'PLAYER_REGISTERED',
        entityType: 'PLAYER_REGISTRATION',
        entityId: registration.id,
        newValues: { playerId, teamId: team.id, competitionId: team.competitionId }
      }
    });
    return registration;
  }

  private async getTeam(transaction: Prisma.TransactionClient, teamId: string) {
    const team = await transaction.team.findUnique({ where: { id: teamId } });
    if (!team) {
      throw new NotFoundException('Team not found');
    }
    return team;
  }

  private async ensureCompetition(competitionId: string): Promise<void> {
    const competition = await this.prisma.competition.findUnique({ where: { id: competitionId } });
    if (!competition) {
      throw new NotFoundException('Competition not found');
    }
  }
}
