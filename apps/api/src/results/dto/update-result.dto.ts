import { IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class UpdateResultDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(99)
  homeGoals?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(99)
  awayGoals?: number | null;

  @IsOptional()
  @IsString()
  @MinLength(2)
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
}
