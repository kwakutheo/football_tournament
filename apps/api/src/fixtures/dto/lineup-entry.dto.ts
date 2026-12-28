import { LineupRole } from '@prisma/client';
import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class LineupEntryDto {
  @IsString()
  playerId!: string;

  @IsString()
  teamId!: string;

  @IsEnum(LineupRole)
  role!: LineupRole;

  @IsBoolean()
  isCaptain!: boolean;

  @IsOptional()
  @IsBoolean()
  isGoalkeeper?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(99)
  shirtNumber?: number;
}
