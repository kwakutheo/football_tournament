import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';

export class BulkPlayerInputDto {
  @IsString()
  @MinLength(1)
  teamId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  fullName!: string;

  @IsBoolean()
  isOutsideOtwetiri!: boolean;
}

export class BulkCreatePlayersDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => BulkPlayerInputDto)
  players!: BulkPlayerInputDto[];
}
