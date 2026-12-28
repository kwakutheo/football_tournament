import { IsInt, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class CorrectResultDto {
  @IsInt()
  @Min(0)
  @Max(99)
  homeGoals!: number;

  @IsInt()
  @Min(0)
  @Max(99)
  awayGoals!: number;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  referee!: string;

  @IsString()
  @MaxLength(240)
  assistantReferees!: string;

  @IsString()
  @MaxLength(2000)
  remarks!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  reason!: string;
}
