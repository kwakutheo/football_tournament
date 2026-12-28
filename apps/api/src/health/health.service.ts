import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  async getHealth(): Promise<{
    status: 'ok' | 'degraded';
    service: string;
    database: 'connected' | 'unavailable';
    timestamp: string;
  }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return {
        status: 'ok',
        service: 'otwetiri-api',
        database: 'connected',
        timestamp: new Date().toISOString()
      };
    } catch {
      return {
        status: 'degraded',
        service: 'otwetiri-api',
        database: 'unavailable',
        timestamp: new Date().toISOString()
      };
    }
  }
}
