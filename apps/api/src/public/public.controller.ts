import { Controller, Get, Param, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { PublicService } from './public.service';

@ApiTags('Public')
@Controller('public')
export class PublicController {
  constructor(private readonly publicService: PublicService) {}

  @Get('tournaments')
  findTournaments() {
    return this.publicService.findTournaments();
  }

  @Get('tournaments/:id')
  findTournament(@Param('id') id: string) {
    return this.publicService.findTournament(id);
  }

  @Get('players/:id')
  findPlayer(@Param('id') id: string) {
    return this.publicService.findPlayer(id);
  }

  @Get('live')
  live() {
    return this.publicService.liveMatches();
  }

  @Get('friendly-matches')
  friendlyMatches() {
    return this.publicService.friendlyMatches();
  }

  @Get('tournaments/:id/discipline')
  discipline(@Param('id') id: string) {
    return this.publicService.discipline(id);
  }

  @Get('tournaments/:id/live')
  liveTournament(@Param('id') id: string) {
    return this.publicService.liveMatches(id);
  }

  @Get('tournaments/:id/fixtures.csv')
  async fixturesCsv(@Param('id') id: string, @Res({ passthrough: true }) response: Response) {
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', 'attachment; filename="otwetiri-public-fixtures.csv"');
    return this.publicService.publicFixturesCsv(id);
  }

  @Get('tournaments/:id/standings.csv')
  async standingsCsv(@Param('id') id: string, @Res({ passthrough: true }) response: Response) {
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', 'attachment; filename="otwetiri-public-standings.csv"');
    return this.publicService.publicStandingsCsv(id);
  }
}
