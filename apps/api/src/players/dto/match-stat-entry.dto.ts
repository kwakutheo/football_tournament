import { IsBoolean, IsInt, IsString, Max, Min } from 'class-validator';

export class MatchStatEntryDto {
  @IsString()
  playerId!: string;

  @IsBoolean()
  appeared!: boolean;

  @IsInt()
  @Min(0)
  @Max(120)
  minutesPlayed!: number;

  @IsInt()
  @Min(0)
  @Max(99)
  goals!: number;

  @IsInt()
  @Min(0)
  @Max(99)
  assists!: number;

  @IsInt()
  @Min(0)
  @Max(2)
  yellowCards!: number;

  @IsInt()
  @Min(0)
  @Max(1)
  redCards!: number;

  @IsInt()
  @Min(0)
  @Max(99)
  saves!: number;

  @IsInt()
  @Min(0)
  @Max(99)
  goalsConceded!: number;

  @IsBoolean()
  cleanSheet!: boolean;
}
