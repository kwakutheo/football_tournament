import { Module } from '@nestjs/common';
import { ResultsController } from './results.controller';
import { ResultsService } from './results.service';
import { PlayersModule } from '../players/players.module';

@Module({
  controllers: [ResultsController],
  providers: [ResultsService],
  imports: [PlayersModule]
})
export class ResultsModule {}
