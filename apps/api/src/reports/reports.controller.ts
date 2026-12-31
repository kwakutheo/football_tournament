import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { administratorRoles, resultEntryRoles } from '../auth/roles.constants';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ReportsService } from './reports.service';

@ApiTags('Reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...administratorRoles)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('fixtures')
  fixtures(@Query('tournamentId') tournamentId?: string) { return this.reportsService.fixtures(tournamentId); }

  @Get('results')
  results(@Query('tournamentId') tournamentId?: string) { return this.reportsService.results(tournamentId); }

  @Get('standings')
  standings(@Query('tournamentId') tournamentId?: string) { return this.reportsService.standings(tournamentId); }

  @Get('statistics')
  statistics(@Query('tournamentId') tournamentId?: string) { return this.reportsService.tournamentStatistics(tournamentId); }

  @Get('discipline')
  @Roles(...resultEntryRoles)
  discipline(@Query('tournamentId') tournamentId?: string) { return this.reportsService.discipline(tournamentId); }

  @Get('fixtures/export')
  async exportFixtures(@Query('tournamentId') tournamentId: string | undefined, @Res({ passthrough: true }) response: Response) {
    const rows = await this.reportsService.fixtures(tournamentId);
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', 'attachment; filename="otwetiri-fixtures.csv"');
    return this.reportsService.toCsv(['competition', 'competitionName', 'matchNumber', 'matchDate', 'kickOffTime', 'venue', 'status', 'published', 'homeTeam', 'homeSuburb', 'awayTeam', 'awaySuburb'], rows);
  }

  @Get('results/export')
  async exportResults(@Query('tournamentId') tournamentId: string | undefined, @Res({ passthrough: true }) response: Response) {
    const rows = await this.reportsService.results(tournamentId);
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', 'attachment; filename="otwetiri-results.csv"');
    return this.reportsService.toCsv(['competition', 'competitionName', 'matchNumber', 'homeTeam', 'awayTeam', 'homeGoals', 'awayGoals', 'referee', 'resultStatus', 'submittedAt', 'approvedAt'], rows);
  }

  @Get('standings/export')
  async exportStandings(@Query('tournamentId') tournamentId: string | undefined, @Res({ passthrough: true }) response: Response) {
    const reports = await this.reportsService.standings(tournamentId);
    const rows = reports.flatMap((report) => report.standings.map((standing) => ({ competition: report.competition, competitionName: report.competitionName, ...standing })));
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', 'attachment; filename="otwetiri-standings.csv"');
    return this.reportsService.toCsv(['competition', 'competitionName', 'rank', 'teamId', 'teamName', 'suburbName', 'played', 'wins', 'draws', 'losses', 'goalsFor', 'goalsAgainst', 'goalDifference', 'points', 'requiresCommitteeDecision'], rows);
  }

  @Get('fixtures/export.pdf')
  async exportFixturesPdf(@Query('tournamentId') tournamentId: string | undefined, @Res() response: Response): Promise<void> {
    const pdf = await this.reportsService.fixturesPdf(tournamentId);
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', 'attachment; filename="otwetiri-fixtures.pdf"');
    response.send(pdf);
  }

  @Get('results/export.pdf')
  async exportResultsPdf(@Query('tournamentId') tournamentId: string | undefined, @Res() response: Response): Promise<void> {
    const pdf = await this.reportsService.resultsPdf(tournamentId);
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', 'attachment; filename="otwetiri-results.pdf"');
    response.send(pdf);
  }

  @Get('standings/export.pdf')
  async exportStandingsPdf(@Query('tournamentId') tournamentId: string | undefined, @Res() response: Response): Promise<void> {
    const pdf = await this.reportsService.standingsPdf(tournamentId);
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', 'attachment; filename="otwetiri-standings.pdf"');
    response.send(pdf);
  }
}
