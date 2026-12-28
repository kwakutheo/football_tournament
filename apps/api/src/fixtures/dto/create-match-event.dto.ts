import { MatchEventType } from '@prisma/client';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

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

  @IsInt()
  @Min(0)
  @Max(130)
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
