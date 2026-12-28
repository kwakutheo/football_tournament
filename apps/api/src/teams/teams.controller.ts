import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../auth/auth.types';
import { administratorRoles } from '../auth/roles.constants';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateTeamDto } from './dto/create-team.dto';
import { UpdateTeamDto } from './dto/update-team.dto';
import { TeamsService } from './teams.service';

@ApiTags('Teams')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...administratorRoles)
@Controller()
export class TeamsController {
  constructor(private readonly teamsService: TeamsService) {}

  @Get('competitions/:competitionId/teams')
  findByCompetition(@Param('competitionId') competitionId: string) {
    return this.teamsService.findByCompetition(competitionId);
  }

  @Post('competitions/:competitionId/teams')
  create(
    @Param('competitionId') competitionId: string,
    @Body() dto: CreateTeamDto,
    @Req() request: AuthenticatedRequest
  ) {
    return this.teamsService.create(competitionId, dto, request.user.sub);
  }

  @Patch('teams/:id')
  update(@Param('id') id: string, @Body() dto: UpdateTeamDto, @Req() request: AuthenticatedRequest) {
    return this.teamsService.update(id, dto, request.user.sub);
  }

  @Delete('teams/:id')
  remove(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.teamsService.remove(id, request.user.sub);
  }
}
