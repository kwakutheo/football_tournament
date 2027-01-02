import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CreateResultDto {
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
}
