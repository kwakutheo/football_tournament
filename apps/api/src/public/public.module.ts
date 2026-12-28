import { Module } from '@nestjs/common';
import { PlayersModule } from '../players/players.module';
import { PublicController } from './public.controller';
import { PublicService } from './public.service';

@Module({
  imports: [PlayersModule],
  controllers: [PublicController],
  providers: [PublicService]
})
export class PublicModule {}
