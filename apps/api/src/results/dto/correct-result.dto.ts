import { IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class CorrectResultDto {
  @IsInt()
  @Min(0)
  @Max(99)
  homeGoals!: number;

  @IsInt()
  @Min(0)
  @Max(99)
  awayGoals!: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  referee?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  assistantReferees?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  remarks?: string | null;

  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  reason!: string;
}
