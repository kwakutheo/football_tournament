import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../auth/auth.types';
import { administratorRoles, systemRoles } from '../auth/roles.constants';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateTournamentDto } from './dto/create-tournament.dto';
import { TournamentsService } from './tournaments.service';

@ApiTags('Tournaments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...administratorRoles)
@Controller('tournaments')
export class TournamentsController {
  constructor(private readonly tournamentsService: TournamentsService) {}

  @Post()
  create(@Body() dto: CreateTournamentDto, @Req() request: AuthenticatedRequest) {
    return this.tournamentsService.create(dto, request.user.sub);
  }

  @Get()
  findAll() {
    return this.tournamentsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.tournamentsService.findOne(id);
  }

  @Patch(':id/activate')
  @Roles(systemRoles.superAdmin)
  activate(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.tournamentsService.activate(id, request.user.sub);
  }

  @Patch(':id/archive')
  @Roles(systemRoles.superAdmin)
  archive(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.tournamentsService.archive(id, request.user.sub);
  }
}
