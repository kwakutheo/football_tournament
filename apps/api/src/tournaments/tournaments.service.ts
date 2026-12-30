import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { CreateTournamentDto } from './dto/create-tournament.dto';

@Injectable()
export class TournamentsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateTournamentDto, userId: string) {
    const name = dto.name.trim();
    const seasonLabel = dto.seasonLabel?.trim() || undefined;
    const startDate = dto.startDate ? new Date(dto.startDate) : undefined;
    const endDate = dto.endDate ? new Date(dto.endDate) : undefined;
    if (name.length < 2 || (seasonLabel !== undefined && seasonLabel.length < 2)) {
      throw new BadRequestException('Tournament name and season label must each be at least 2 characters');
    }
    if (startDate && endDate && endDate < startDate) {
      throw new BadRequestException('The tournament end date cannot be before its start date');
    }

    return this.prisma.$transaction(async (transaction) => {
      const tournament = await transaction.tournament.create({
        data: {
          name,
          seasonLabel,
          description: dto.description?.trim(),
          location: dto.location?.trim(),
          startDate,
          endDate,
          competitions: {
            create: [
              { name: 'Junior Competition', code: 'JUNIOR' },
              { name: 'Senior Competition', code: 'SENIOR' }
            ]
          }
        },
        include: { competitions: true }
      });

      await transaction.auditLog.create({
        data: {
          userId,
          action: 'TOURNAMENT_CREATED',
          entityType: 'TOURNAMENT',
          entityId: tournament.id,
          newValues: tournament as unknown as Prisma.InputJsonValue
        }
      });

      return tournament;
    });
  }

  findAll() {
    return this.prisma.tournament.findMany({
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      include: {
        competitions: {
          include: { _count: { select: { teams: true, fixtures: true } } }
        }
      }
    });
  }

  async findOne(id: string) {
    const tournament = await this.prisma.tournament.findUnique({
      where: { id },
      include: {
        competitions: {
          include: {
            teams: { orderBy: { teamNumber: 'asc' } },
            ballot: { include: { assignments: { include: { team: true } } } },
            fixtures: {
              include: { homeTeam: true, awayTeam: true, result: true },
              orderBy: { matchNumber: 'asc' }
            }
          },
          orderBy: { code: 'asc' }
        }
      }
    });

    if (!tournament) {
      throw new NotFoundException('Tournament not found');
    }

    return tournament;
  }

  async activate(id: string, userId: string) {
    return this.prisma.$transaction(async (transaction) => {
      const tournament = await transaction.tournament.findUnique({ where: { id } });
      if (!tournament) {
        throw new NotFoundException('Tournament not found');
      }

      await transaction.tournament.updateMany({
        where: { status: 'ACTIVE', id: { not: id } },
        data: { status: 'ARCHIVED' }
      });
      const activatedTournament = await transaction.tournament.update({ where: { id }, data: { status: 'ACTIVE' } });
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'TOURNAMENT_ACTIVATED',
          entityType: 'TOURNAMENT',
          entityId: id,
          oldValues: { status: tournament.status },
          newValues: { status: activatedTournament.status }
        }
      });
      return activatedTournament;
    });
  }

  async archive(id: string, userId: string) {
    return this.prisma.$transaction(async (transaction) => {
      const tournament = await transaction.tournament.findUnique({ where: { id } });
      if (!tournament) {
        throw new NotFoundException('Tournament not found');
      }

      const archivedTournament = await transaction.tournament.update({ where: { id }, data: { status: 'ARCHIVED' } });
      await transaction.auditLog.create({
        data: {
          userId,
          action: 'TOURNAMENT_ARCHIVED',
          entityType: 'TOURNAMENT',
          entityId: id,
          oldValues: { status: tournament.status },
          newValues: { status: archivedTournament.status }
        }
      });
      return archivedTournament;
    });
  }
}
