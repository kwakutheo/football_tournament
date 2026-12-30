import { Module } from '@nestjs/common';
import { FriendlyMatchesController } from './friendly-matches.controller';
import { FriendlyMatchesService } from './friendly-matches.service';

@Module({
  controllers: [FriendlyMatchesController],
  providers: [FriendlyMatchesService],
  exports: [FriendlyMatchesService]
})
export class FriendlyMatchesModule {}
