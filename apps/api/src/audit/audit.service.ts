import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(entityType?: string, action?: string) {
    return this.prisma.auditLog.findMany({
      where: {
        entityType: entityType || undefined,
        action: action || undefined
      },
      include: { user: { select: { id: true, username: true, fullName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 300
    });
  }
}
