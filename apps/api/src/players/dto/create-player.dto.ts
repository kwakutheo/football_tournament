import { IsBoolean, IsString, MaxLength, MinLength } from 'class-validator';

export class CreatePlayerDto {
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  fullName!: string;

  @IsBoolean()
  isOutsideOtwetiri!: boolean;
}
