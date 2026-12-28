import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../auth/auth.types';
import { administratorRoles } from '../auth/roles.constants';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BallotsService } from './ballots.service';
import { CorrectBallotDto } from './dto/correct-ballot.dto';
import { SetBallotAssignmentsDto } from './dto/set-ballot-assignments.dto';

@ApiTags('Ballots')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...administratorRoles)
@Controller()
export class BallotsController {
  constructor(private readonly ballotsService: BallotsService) {}

  @Get('competitions/:competitionId/ballot')
  findByCompetition(@Param('competitionId') competitionId: string) {
    return this.ballotsService.findByCompetition(competitionId);
  }

  @Post('competitions/:competitionId/ballot')
  create(@Param('competitionId') competitionId: string, @Req() request: AuthenticatedRequest) {
    return this.ballotsService.create(competitionId, request.user.sub);
  }

  @Post('ballots/:id/assignments')
  setAssignments(
    @Param('id') id: string,
    @Body() dto: SetBallotAssignmentsDto,
    @Req() request: AuthenticatedRequest
  ) {
    return this.ballotsService.setAssignments(id, dto, request.user.sub);
  }

  @Post('ballots/:id/confirm')
  confirm(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.ballotsService.confirm(id, request.user.sub);
  }

  @Post('ballots/:id/correct')
  correct(
    @Param('id') id: string,
    @Body() dto: CorrectBallotDto,
    @Req() request: AuthenticatedRequest
  ) {
    return this.ballotsService.correct(id, dto, request.user.sub);
  }
}
