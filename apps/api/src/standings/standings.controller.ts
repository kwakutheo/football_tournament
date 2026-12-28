import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { administratorRoles } from '../auth/roles.constants';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { StandingsService } from './standings.service';

@ApiTags('Standings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...administratorRoles)
@Controller('competitions')
export class StandingsController {
  constructor(private readonly standingsService: StandingsService) {}

  @Get(':competitionId/standings')
  findByCompetition(@Param('competitionId') competitionId: string) {
    return this.standingsService.findByCompetition(competitionId);
  }
}
