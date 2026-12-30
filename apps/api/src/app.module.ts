import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { BallotsModule } from './ballots/ballots.module';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { FixturesModule } from './fixtures/fixtures.module';
import { ResultsModule } from './results/results.module';
import { TeamsModule } from './teams/teams.module';
import { TournamentsModule } from './tournaments/tournaments.module';
import { StandingsModule } from './standings/standings.module';
import { PlayersModule } from './players/players.module';
import { PublicModule } from './public/public.module';
import { ReportsModule } from './reports/reports.module';
import { MatchEventsModule } from './match-events/match-events.module';
import { AuditModule } from './audit/audit.module';
import { UsersModule } from './users/users.module';
import { FriendlyMatchesModule } from './friendly-matches/friendly-matches.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    AuthModule,
    HealthModule,
    FixturesModule,
    ResultsModule,
    TournamentsModule,
    TeamsModule,
    BallotsModule,
    StandingsModule,
    PlayersModule,
    PublicModule,
    ReportsModule,
    MatchEventsModule,
    AuditModule,
    UsersModule,
    FriendlyMatchesModule
  ]
})
export class AppModule {}
