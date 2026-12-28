import { FixtureStatus } from '@prisma/client';
import { IsDateString, IsEnum, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class UpdateFixtureDto {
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
