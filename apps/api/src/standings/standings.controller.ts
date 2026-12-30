import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../auth/auth.types';
import { administratorRoles } from '../auth/roles.constants';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { StandingsService } from './standings.service';
import { RecordTieBreakerRulingDto } from './dto/record-tie-breaker-ruling.dto';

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

  @Post(':competitionId/tie-breaker-rulings')
  recordTieBreakerRuling(
    @Param('competitionId') competitionId: string,
    @Body() dto: RecordTieBreakerRulingDto,
    @Req() request: AuthenticatedRequest
  ) {
    return this.standingsService.recordTieBreakerRuling(competitionId, dto, request.user.sub);
  }
}
