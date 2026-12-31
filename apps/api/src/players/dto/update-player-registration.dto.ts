import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { PlayerRegistrationStatus } from '@prisma/client';

export class UpdatePlayerRegistrationDto {
  @IsOptional()
  @IsEnum(PlayerRegistrationStatus)
  status?: PlayerRegistrationStatus;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  teamId?: string;

  @IsOptional()
  @IsBoolean()
  isOutsideOtwetiri?: boolean;
}
