import { FixtureStatus } from '@prisma/client';
import { IsDateString, IsEnum, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class UpdateFriendlyMatchDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  homeTeamName?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  awayTeamName?: string;

  @IsOptional()
  @IsDateString()
  matchDate?: string | null;

  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  kickOffTime?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  venue?: string | null;

  @IsOptional()
  @IsEnum(FixtureStatus)
  status?: FixtureStatus;
}
