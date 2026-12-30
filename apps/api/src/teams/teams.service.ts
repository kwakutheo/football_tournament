import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CreateTeamDto } from './dto/create-team.dto';
import { UpdateTeamDto } from './dto/update-team.dto';

@Injectable()
export class TeamsService {
  constructor(private readonly prisma: PrismaService) {}

  async findByCompetition(competitionId: string) {
    await this.ensureCompetition(competitionId);
    return this.prisma.team.findMany({
      where: { competitionId },
      orderBy: [{ teamNumber: 'asc' }, { name: 'asc' }]
    });
  }

  async create(competitionId: string, dto: CreateTeamDto, userId: string) {
    await this.ensureCompetition(competitionId);
    const teamCount = await this.prisma.team.count({ where: { competitionId } });
    if (teamCount >= 4) {
      throw new ConflictException('A competition can have only four teams');
    }

    const name = dto.name.trim();
    const suburbName = dto.suburbName.trim();
    if (name.length < 2 || suburbName.length < 2) {
      throw new BadRequestException('Team name and suburb must each be at least 2 characters');
    }

    const duplicate = await this.prisma.team.findFirst({
      where: { competitionId, name: { equals: name, mode: 'insensitive' } }
    });
    if (duplicate) {
      throw new ConflictException('A team with this name already exists in the competition');
    }

    return this.prisma.$transaction(async (transaction) => {
      const team = await transaction.team.create({
        data: {
          competitionId,
          name,
          suburbName
        }
      });
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'TEAM_CREATED',
          entityType: 'TEAM',
          entityId: team.id,
          newValues: team
        }
      });
      return team;
    });
  }

  async update(teamId: string, dto: UpdateTeamDto, userId: string) {
    const existing = await this.prisma.team.findUnique({ where: { id: teamId } });
    if (!existing) {
      throw new NotFoundException('Team not found');
    }

    const name = dto.name === undefined ? existing.name : dto.name.trim();
    const suburbName = dto.suburbName === undefined ? existing.suburbName : dto.suburbName.trim();
    if (name.length < 2 || suburbName.length < 2) {
      throw new BadRequestException('Team name and suburb must each be at least 2 characters');
    }
    if (dto.name === undefined && dto.suburbName === undefined) {
      throw new BadRequestException('At least one team field must be provided');
    }

    const ballot = await this.prisma.ballot.findUnique({
      where: { competitionId: existing.competitionId },
      select: { status: true }
    });
    if (ballot?.status === 'CONFIRMED') {
      throw new ConflictException('Teams cannot be edited after ballot confirmation');
    }

    const duplicate = await this.prisma.team.findFirst({
      where: {
        competitionId: existing.competitionId,
        id: { not: teamId },
        name: { equals: name, mode: 'insensitive' }
      }
    });
    if (duplicate) {
      throw new ConflictException('A team with this name already exists in the competition');
    }

    const team = await this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.team.update({
        where: { id: teamId },
        data: {
          name,
          suburbName
        }
      });
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'TEAM_UPDATED',
          entityType: 'TEAM',
          entityId: teamId,
          oldValues: existing,
          newValues: updated
        }
      });
      return updated;
    });

    return team;
  }

  async remove(teamId: string, userId: string) {
    const existing = await this.prisma.team.findUnique({
      where: { id: teamId },
      include: { competition: { include: { ballot: true } } }
    });
    if (!existing) {
      throw new NotFoundException('Team not found');
    }
    if (existing.competition.ballot?.status === 'CONFIRMED') {
      throw new ConflictException('Teams cannot be removed after ballot confirmation');
    }

    await this.prisma.$transaction(async (transaction) => {
      await transaction.team.delete({ where: { id: teamId } });
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'TEAM_DELETED',
          entityType: 'TEAM',
          entityId: teamId,
          oldValues: existing
        }
      });
    });

    return { deleted: true };
  }

  private async ensureCompetition(competitionId: string): Promise<void> {
    const competition = await this.prisma.competition.findUnique({ where: { id: competitionId } });
    if (!competition) {
      throw new NotFoundException('Competition not found');
    }
  }
}
