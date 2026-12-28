import { IsEnum } from 'class-validator';
import { PlayerRegistrationStatus } from '@prisma/client';

export class UpdatePlayerRegistrationDto {
  @IsEnum(PlayerRegistrationStatus)
  status!: PlayerRegistrationStatus;
}
