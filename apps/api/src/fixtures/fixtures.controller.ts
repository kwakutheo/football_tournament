import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../auth/auth.types';
import { administratorRoles, liveEventRoles, resultEntryRoles } from '../auth/roles.constants';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UpdateFixtureDto } from './dto/update-fixture.dto';
import { SaveLineupDto } from './dto/save-lineup.dto';
import { StartFixtureDto } from './dto/start-fixture.dto';
import { FixturesService } from './fixtures.service';

@ApiTags('Fixtures')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...administratorRoles)
@Controller()
export class FixturesController {
  constructor(private readonly fixturesService: FixturesService) {}

  @Post('competitions/:competitionId/fixtures/generate')
  generate(@Param('competitionId') competitionId: string, @Req() request: AuthenticatedRequest) {
    return this.fixturesService.generate(competitionId, request.user.sub);
  }

  @Get('competitions/:competitionId/fixtures')
  findByCompetition(@Param('competitionId') competitionId: string) {
    return this.fixturesService.findByCompetition(competitionId);
  }

  @Get('matchday/tournaments')
  @Roles(...liveEventRoles)
  matchdayTournaments() {
    return this.fixturesService.matchdayTournaments();
  }

  @Get('fixtures/:id')
  findOne(@Param('id') id: string) {
    return this.fixturesService.findOne(id);
  }

  @Get('fixtures/:id/matchday')
  @Roles(...liveEventRoles)
  matchday(@Param('id') id: string) {
    return this.fixturesService.matchday(id);
  }

  @Get('fixtures/:id/previous-lineup/:teamId')
  @Roles(...resultEntryRoles)
  previousLineup(@Param('id') id: string, @Param('teamId') teamId: string) {
    return this.fixturesService.previousLineup(id, teamId);
  }

  @Post('fixtures/:id/lineup')
  @Roles(...resultEntryRoles)
  saveLineup(@Param('id') id: string, @Body() dto: SaveLineupDto, @Req() request: AuthenticatedRequest) {
    return this.fixturesService.saveLineup(id, dto, request.user.sub);
  }

  @Post('fixtures/:id/start')
  @Roles(...resultEntryRoles)
  start(@Param('id') id: string, @Body() dto: StartFixtureDto | undefined, @Req() request: AuthenticatedRequest) {
    return this.fixturesService.start(id, request.user.sub, dto);
  }

  @Post('fixtures/:id/half-time')
  @Roles(...resultEntryRoles)
  halfTime(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.fixturesService.halfTime(id, request.user.sub);
  }

  @Post('fixtures/:id/second-half')
  @Roles(...resultEntryRoles)
  startSecondHalf(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.fixturesService.startSecondHalf(id, request.user.sub);
  }

  @Post('fixtures/:id/full-time')
  @Roles(...resultEntryRoles)
  finish(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.fixturesService.finish(id, request.user.sub);
  }

  @Patch('fixtures/:id')
  update(@Param('id') id: string, @Body() dto: UpdateFixtureDto, @Req() request: AuthenticatedRequest) {
    return this.fixturesService.update(id, dto, request.user.sub);
  }

  @Post('fixtures/:id/publish')
  publish(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.fixturesService.publish(id, request.user.sub);
  }
}
