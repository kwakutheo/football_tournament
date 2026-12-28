import { AwardType } from '@prisma/client';
import { IsEnum, IsString, MaxLength, MinLength } from 'class-validator';

export class DecideAwardDto {
  @IsString()
  @MinLength(1)
  playerId!: string;

  @IsEnum(AwardType)
  awardType!: AwardType;

  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  decisionReason!: string;
}
