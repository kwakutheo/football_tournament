import { IsString, MinLength } from 'class-validator';

export class RegisterPlayerDto {
  @IsString()
  @MinLength(1)
  playerId!: string;
}
