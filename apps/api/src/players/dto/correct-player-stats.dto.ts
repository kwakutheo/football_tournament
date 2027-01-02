import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsOptional, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { MatchStatEntryDto } from './match-stat-entry.dto';

export class CorrectPlayerStatsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MatchStatEntryDto)
  entries!: MatchStatEntryDto[];

  @IsOptional()
  @IsString()
  motmPlayerId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  reason!: string;

  @IsOptional()
  @IsBoolean()
  allowUnmatchedGoals?: boolean;
}
