import { IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class CreateResultDto {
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

  @IsOptional()
  @IsString()
  @MaxLength(240)
  assistantReferees?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  remarks?: string;
}
