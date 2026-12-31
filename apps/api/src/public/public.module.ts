import { Module } from '@nestjs/common';
import { PlayersModule } from '../players/players.module';
import { FriendlyMatchesModule } from '../friendly-matches/friendly-matches.module';
import { ReportsModule } from '../reports/reports.module';
import { PublicController } from './public.controller';
import { PublicService } from './public.service';

@Module({
  imports: [PlayersModule, FriendlyMatchesModule, ReportsModule],
  controllers: [PublicController],
  providers: [PublicService]
})
export class PublicModule {}
