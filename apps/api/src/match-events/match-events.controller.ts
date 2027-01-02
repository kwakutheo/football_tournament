import { Body, Controller, Delete, Get, Headers, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../auth/auth.types';
import { liveEventRoles, resultEntryRoles } from '../auth/roles.constants';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AssignEventPlayerDto } from './dto/assign-event-player.dto';
import { CreateMatchEventDto } from './dto/create-match-event.dto';
import { UpdateMatchEventDto } from './dto/update-match-event.dto';
import { MatchEventsService } from './match-events.service';

@ApiTags('Match Events')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...liveEventRoles)
@Controller()
export class MatchEventsController {
  constructor(private readonly matchEventsService: MatchEventsService) {}

  @Get('fixtures/:fixtureId/events')
  findByFixture(@Param('fixtureId') fixtureId: string) {
    return this.matchEventsService.findByFixture(fixtureId);
  }

  @Post('fixtures/:fixtureId/events')
  create(@Param('fixtureId') fixtureId: string, @Body() dto: CreateMatchEventDto, @Headers('idempotency-key') idempotencyKey: string | undefined, @Req() request: AuthenticatedRequest) {
    return this.matchEventsService.create(fixtureId, dto, request.user.sub, idempotencyKey);
  }

  @Patch('match-events/:id')
  @Roles(...resultEntryRoles)
  update(@Param('id') id: string, @Body() dto: UpdateMatchEventDto, @Req() request: AuthenticatedRequest) {
    return this.matchEventsService.update(id, dto, request.user.sub);
  }

  @Patch('match-events/:id/assign-player')
  @Roles(...resultEntryRoles)
  assignPlayer(@Param('id') id: string, @Body() dto: AssignEventPlayerDto, @Req() request: AuthenticatedRequest) {
    return this.matchEventsService.assignPlayer(id, dto, request.user.sub);
  }

  @Delete('match-events/:id')
  @Roles(...resultEntryRoles)
  remove(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.matchEventsService.remove(id, request.user.sub);
  }
}
