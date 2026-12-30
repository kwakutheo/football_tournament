import { FriendlyMatchEventType, FriendlyTeamSide } from '@prisma/client';
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CreateFriendlyEventDto {
  @IsEnum(FriendlyTeamSide)
  side!: FriendlyTeamSide;

  @IsEnum(FriendlyMatchEventType)
  type!: FriendlyMatchEventType;

  @IsInt()
  @Min(1)
  @Max(130)
  minute!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  addedTime?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  scorerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
