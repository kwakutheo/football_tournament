import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../auth/auth.types';
import { administratorRoles, liveEventRoles, resultEntryRoles } from '../auth/roles.constants';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CorrectPlayerStatsDto } from './dto/correct-player-stats.dto';
import { BulkCreatePlayersDto } from './dto/bulk-create-players.dto';
import { CreatePlayerDto } from './dto/create-player.dto';
import { DecideAwardDto } from './dto/decide-award.dto';
import { RegisterPlayerDto } from './dto/register-player.dto';
import { SavePlayerStatsDto } from './dto/save-player-stats.dto';
import { UpdatePlayerRegistrationDto } from './dto/update-player-registration.dto';
import { PlayerStatisticsService } from './player-statistics.service';
import { PlayersService } from './players.service';

@ApiTags('Players')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class PlayersController {
  constructor(
    private readonly playersService: PlayersService,
    private readonly playerStatisticsService: PlayerStatisticsService
  ) {}

  @Get('competitions/:competitionId/players')
  @Roles(...liveEventRoles)
  findByCompetition(@Param('competitionId') competitionId: string) {
    return this.playersService.findByCompetition(competitionId);
  }

  @Post('teams/:teamId/players')
  @Roles(...administratorRoles)
  createAndRegister(@Param('teamId') teamId: string, @Body() dto: CreatePlayerDto, @Req() request: AuthenticatedRequest) {
    return this.playersService.createAndRegister(teamId, dto, request.user.sub);
  }

  @Post('teams/:teamId/player-registrations')
  @Roles(...administratorRoles)
  registerExisting(@Param('teamId') teamId: string, @Body() dto: RegisterPlayerDto, @Req() request: AuthenticatedRequest) {
    return this.playersService.registerExisting(teamId, dto, request.user.sub);
  }

  @Post('competitions/:competitionId/players/bulk')
  @Roles(...administratorRoles)
  bulkCreateAndRegister(
    @Param('competitionId') competitionId: string,
    @Body() dto: BulkCreatePlayersDto,
    @Req() request: AuthenticatedRequest
  ) {
    return this.playersService.bulkCreateAndRegister(competitionId, dto, request.user.sub);
  }

  @Patch('player-registrations/:id')
  @Roles(...administratorRoles)
  updateRegistration(
    @Param('id') id: string,
    @Body() dto: UpdatePlayerRegistrationDto,
    @Req() request: AuthenticatedRequest
  ) {
    return this.playersService.updateRegistration(id, dto, request.user.sub);
  }

  @Get('players/:id')
  @Roles(...resultEntryRoles)
  findOne(@Param('id') id: string) {
    return this.playersService.findOne(id);
  }

  @Get('results/:id/player-stats')
  @Roles(...resultEntryRoles)
  getForResult(@Param('id') id: string) {
    return this.playerStatisticsService.getForResult(id);
  }

  @Post('results/:id/player-stats')
  @Roles(...resultEntryRoles)
  saveForResult(@Param('id') id: string, @Body() dto: SavePlayerStatsDto, @Req() request: AuthenticatedRequest) {
    return this.playerStatisticsService.saveForResult(id, dto, request.user.sub);
  }

  @Post('results/:id/player-stats/correct')
  @Roles(...administratorRoles)
  correctForResult(@Param('id') id: string, @Body() dto: CorrectPlayerStatsDto, @Req() request: AuthenticatedRequest) {
    return this.playerStatisticsService.correctForResult(id, dto, request.user.sub, request.user.roles);
  }

  @Get('competitions/:competitionId/player-statistics')
  @Roles(...resultEntryRoles)
  competitionStatistics(@Param('competitionId') competitionId: string) {
    return this.playerStatisticsService.competitionStatistics(competitionId);
  }

  @Get('competitions/:competitionId/awards')
  @Roles(...resultEntryRoles)
  awardsByCompetition(@Param('competitionId') competitionId: string) {
    return this.playersService.awardsByCompetition(competitionId);
  }

  @Post('competitions/:competitionId/awards')
  @Roles(...administratorRoles)
  decideAward(
    @Param('competitionId') competitionId: string,
    @Body() dto: DecideAwardDto,
    @Req() request: AuthenticatedRequest
  ) {
    return this.playersService.decideAward(competitionId, dto, request.user.sub);
  }
}
