import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../auth/auth.types';
import { administratorRoles, resultEntryRoles } from '../auth/roles.constants';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ApproveResultDto } from './dto/approve-result.dto';
import { CorrectResultDto } from './dto/correct-result.dto';
import { CreateResultDto } from './dto/create-result.dto';
import { ForfeitMatchDto } from './dto/forfeit-match.dto';
import { RejectResultDto } from './dto/reject-result.dto';
import { SubmitResultDto } from './dto/submit-result.dto';
import { UpdateResultDto } from './dto/update-result.dto';
import { ResultsService } from './results.service';

@ApiTags('Results')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class ResultsController {
  constructor(private readonly resultsService: ResultsService) {}

  @Post('fixtures/:fixtureId/results')
  @Roles(...resultEntryRoles)
  create(@Param('fixtureId') fixtureId: string, @Body() dto: CreateResultDto, @Req() request: AuthenticatedRequest) {
    return this.resultsService.create(fixtureId, dto, request.user.sub);
  }

  @Patch('results/:id')
  @Roles(...resultEntryRoles)
  update(@Param('id') id: string, @Body() dto: UpdateResultDto, @Req() request: AuthenticatedRequest) {
    return this.resultsService.update(id, dto, request.user.sub);
  }

  @Post('results/:id/submit')
  @Roles(...resultEntryRoles)
  submit(@Param('id') id: string, @Body() dto: SubmitResultDto | undefined, @Req() request: AuthenticatedRequest) {
    return this.resultsService.submit(id, request.user.sub, request.user.roles, dto);
  }

  @Post('results/:id/approve')
  @Roles(...administratorRoles)
  approve(@Param('id') id: string, @Body() dto: ApproveResultDto | undefined, @Req() request: AuthenticatedRequest) {
    return this.resultsService.approve(id, request.user.sub, dto);
  }

  @Post('results/:id/reject')
  @Roles(...administratorRoles)
  reject(@Param('id') id: string, @Body() dto: RejectResultDto, @Req() request: AuthenticatedRequest) {
    return this.resultsService.reject(id, dto, request.user.sub);
  }

  @Post('results/:id/correct')
  @Roles(...administratorRoles)
  correct(@Param('id') id: string, @Body() dto: CorrectResultDto, @Req() request: AuthenticatedRequest) {
    return this.resultsService.correct(id, dto, request.user.sub);
  }

  @Post('fixtures/:fixtureId/forfeit')
  @Roles(...administratorRoles)
  forfeit(@Param('fixtureId') fixtureId: string, @Body() dto: ForfeitMatchDto, @Req() request: AuthenticatedRequest) {
    return this.resultsService.forfeit(fixtureId, dto, request.user.sub);
  }

  @Get('results/:id/history')
  @Roles(...resultEntryRoles)
  history(@Param('id') id: string) {
    return this.resultsService.history(id);
  }
}
