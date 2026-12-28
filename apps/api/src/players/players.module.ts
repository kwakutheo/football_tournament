import { Module } from '@nestjs/common';
import { PlayersController } from './players.controller';
import { PlayerStatisticsService } from './player-statistics.service';
import { PlayersService } from './players.service';

@Module({
  controllers: [PlayersController],
  providers: [PlayersService, PlayerStatisticsService],
  exports: [PlayerStatisticsService]
})
export class PlayersModule {}
