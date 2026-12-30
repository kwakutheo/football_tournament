import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../database/prisma.service';
import { administratorRoles, systemRoles } from '../auth/roles.constants';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

const userInclude = { userRoles: { include: { role: true } } } as const;

type Actor = { sub: string; roles: string[] };

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    const users = await this.prisma.user.findMany({ include: userInclude, orderBy: [{ isActive: 'desc' }, { fullName: 'asc' }] });
    return users.map((user) => this.sanitize(user));
  }

  async create(dto: CreateUserDto, actor: Actor) {
    const fullName = dto.fullName.trim();
    if (fullName.length < 2) {
      throw new BadRequestException('Full name must contain at least 2 characters');
    }
    const username = dto.username.trim().toLowerCase();
    const roleNames = [...new Set(dto.roles?.length ? dto.roles : [systemRoles.liveReporter])];
    this.ensureRoleAssignmentAllowed(roleNames, actor);
    const passwordHash = await bcrypt.hash(dto.password, 12);

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const roles = await this.ensureRoles(transaction, roleNames);
        const user = await transaction.user.create({
          data: {
            fullName,
            username,
            passwordHash,
            userRoles: { create: roles.map((role) => ({ roleId: role.id })) }
          },
          include: userInclude
        });
        await transaction.auditLog.create({
          data: {
            userId: actor.sub,
            action: 'USER_CREATED',
            entityType: 'USER',
            entityId: user.id,
            newValues: this.sanitize(user) as unknown as Prisma.InputJsonValue
          }
        });
        return this.sanitize(user);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('That username is already in use');
      }
      throw error;
    }
  }

  async update(userId: string, dto: UpdateUserDto, actor: Actor) {
    const existing = await this.prisma.user.findUnique({ where: { id: userId }, include: userInclude });
    if (!existing) {
      throw new NotFoundException('User not found');
    }
    if (userId === actor.sub && dto.isActive === false) {
      throw new ForbiddenException('You cannot deactivate your own account');
    }
    if (dto.fullName !== undefined && dto.fullName.trim().length < 2) {
      throw new BadRequestException('Full name must contain at least 2 characters');
    }

    const currentRoles = existing.userRoles.map(({ role }) => role.name);
    const nextRoles = [...new Set(dto.roles ?? currentRoles)];
    if (currentRoles.some((role) => administratorRoles.includes(role as typeof administratorRoles[number])) && !actor.roles.includes(systemRoles.superAdmin) && userId !== actor.sub) {
      throw new ForbiddenException('Only a super administrator can manage administrator accounts');
    }
    this.ensureRoleAssignmentAllowed(nextRoles, actor);
    if (userId === actor.sub && !nextRoles.some((role) => administratorRoles.includes(role as typeof administratorRoles[number]))) {
      throw new ForbiddenException('You cannot remove your own administrator access');
    }
    if (existing.isActive && currentRoles.includes(systemRoles.superAdmin) && (!nextRoles.includes(systemRoles.superAdmin) || dto.isActive === false)) {
      await this.ensureAnotherActiveSuperAdmin(userId);
    }

    const passwordHash = dto.password ? await bcrypt.hash(dto.password, 12) : undefined;
    return this.prisma.$transaction(async (transaction) => {
      const roles = await this.ensureRoles(transaction, nextRoles);
      const updated = await transaction.user.update({
        where: { id: userId },
        data: {
          fullName: dto.fullName?.trim(),
          passwordHash,
          isActive: dto.isActive,
          userRoles: {
            deleteMany: {},
            create: roles.map((role) => ({ roleId: role.id }))
          }
        },
        include: userInclude
      });
      await transaction.auditLog.create({
        data: {
          userId: actor.sub,
          action: 'USER_ACCESS_UPDATED',
          entityType: 'USER',
          entityId: userId,
          oldValues: this.sanitize(existing) as unknown as Prisma.InputJsonValue,
          newValues: this.sanitize(updated) as unknown as Prisma.InputJsonValue
        }
      });
      return this.sanitize(updated);
    });
  }

  private ensureRoleAssignmentAllowed(roleNames: string[], actor: Actor): void {
    const allowedRoles = Object.values(systemRoles) as string[];
    if (roleNames.length === 0 || roleNames.some((role) => !allowedRoles.includes(role))) {
      throw new ForbiddenException('One or more requested roles are not allowed');
    }
    if (roleNames.includes(systemRoles.superAdmin) && !actor.roles.includes(systemRoles.superAdmin)) {
      throw new ForbiddenException('Only a super administrator can assign super administrator access');
    }
    if (roleNames.includes(systemRoles.committeeAdmin) && !actor.roles.includes(systemRoles.superAdmin)) {
      throw new ForbiddenException('Only a super administrator can assign committee administrator access');
    }
  }

  private async ensureAnotherActiveSuperAdmin(userId: string): Promise<void> {
    const count = await this.prisma.user.count({
      where: {
        isActive: true,
        id: { not: userId },
        userRoles: { some: { role: { name: systemRoles.superAdmin } } }
      }
    });
    if (count === 0) {
      throw new ConflictException('At least one active super administrator must remain');
    }
  }

  private async ensureRoles(transaction: Prisma.TransactionClient, roleNames: string[]) {
    return Promise.all(roleNames.map((name) => transaction.role.upsert({ where: { name }, update: {}, create: { name } })));
  }

  private sanitize(user: { id: string; fullName: string; username: string; isActive: boolean; createdAt: Date; updatedAt: Date; userRoles: Array<{ role: { name: string } }> }) {
    return {
      id: user.id,
      fullName: user.fullName,
      username: user.username,
      isActive: user.isActive,
      roles: user.userRoles.map(({ role }) => role.name),
      createdAt: user.createdAt,
      updatedAt: user.updatedAt
    };
  }
}
