import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsString, MinLength, ValidateNested } from 'class-validator';
import { MatchStatEntryDto } from './match-stat-entry.dto';

export class SavePlayerStatsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => MatchStatEntryDto)
  entries!: MatchStatEntryDto[];

  @IsString()
  @MinLength(1)
  motmPlayerId!: string;
}
