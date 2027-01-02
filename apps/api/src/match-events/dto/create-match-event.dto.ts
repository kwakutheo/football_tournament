import { MatchEventType } from '@prisma/client';
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CreateMatchEventDto {
  @IsEnum(MatchEventType)
  type!: MatchEventType;

  @IsString()
  teamId!: string;

  @IsOptional()
  @IsString()
  playerId?: string;

  @IsOptional()
  @IsString()
  relatedPlayerId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  unlistedPlayerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  unlistedRelatedPlayerName?: string;

  @IsInt()
  @Min(1)
  @Max(25)
  minute!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  addedTime?: number;

  @IsOptional()
  @IsString()
  @Max(500)
  notes?: string;
}
