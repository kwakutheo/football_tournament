import { IsString, MaxLength, MinLength } from 'class-validator';
import { SavePlayerStatsDto } from './save-player-stats.dto';

export class CorrectPlayerStatsDto extends SavePlayerStatsDto {
  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  reason!: string;
}
