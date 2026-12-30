import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class RecordTieBreakerRulingDto {
  @IsInt()
  @Min(1)
  @Max(99)
  position!: number;

  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(64)
  @IsString({ each: true })
  teamIds!: string[];

  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  reason!: string;
}
