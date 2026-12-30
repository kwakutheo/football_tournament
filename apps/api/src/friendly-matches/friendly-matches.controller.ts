import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../auth/auth.types';
import { administratorRoles, liveEventRoles, resultEntryRoles } from '../auth/roles.constants';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CreateFriendlyEventDto } from './dto/create-friendly-event.dto';
import { CreateFriendlyMatchDto } from './dto/create-friendly-match.dto';
import { UpdateFriendlyMatchDto } from './dto/update-friendly-match.dto';
import { FriendlyMatchesService } from './friendly-matches.service';

@ApiTags('Friendly Matches')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...liveEventRoles)
@Controller('friendly-matches')
export class FriendlyMatchesController {
  constructor(private readonly friendlyMatchesService: FriendlyMatchesService) {}

  @Get()
  findAll() {
    return this.friendlyMatchesService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.friendlyMatchesService.findOne(id);
  }

  @Post()
  @Roles(...administratorRoles)
  create(@Body() dto: CreateFriendlyMatchDto, @Req() request: AuthenticatedRequest) {
    return this.friendlyMatchesService.create(dto, request.user.sub);
  }

  @Patch(':id')
  @Roles(...administratorRoles)
  update(@Param('id') id: string, @Body() dto: UpdateFriendlyMatchDto, @Req() request: AuthenticatedRequest) {
    return this.friendlyMatchesService.update(id, dto, request.user.sub);
  }

  @Post(':id/publish')
  @Roles(...administratorRoles)
  publish(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.friendlyMatchesService.publish(id, request.user.sub);
  }

  @Post(':id/start')
  @Roles(...resultEntryRoles)
  start(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.friendlyMatchesService.start(id, request.user.sub);
  }

  @Post(':id/half-time')
  @Roles(...resultEntryRoles)
  halfTime(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.friendlyMatchesService.halfTime(id, request.user.sub);
  }

  @Post(':id/second-half')
  @Roles(...resultEntryRoles)
  secondHalf(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.friendlyMatchesService.startSecondHalf(id, request.user.sub);
  }

  @Post(':id/full-time')
  @Roles(...resultEntryRoles)
  fullTime(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.friendlyMatchesService.finish(id, request.user.sub);
  }

  @Post(':id/events')
  createEvent(@Param('id') id: string, @Body() dto: CreateFriendlyEventDto, @Req() request: AuthenticatedRequest) {
    return this.friendlyMatchesService.createEvent(id, dto, request.user.sub);
  }

  @Delete('events/:eventId')
  @Roles(...resultEntryRoles)
  removeEvent(@Param('eventId') eventId: string, @Req() request: AuthenticatedRequest) {
    return this.friendlyMatchesService.removeEvent(eventId, request.user.sub);
  }
}
