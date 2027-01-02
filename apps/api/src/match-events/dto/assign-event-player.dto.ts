import { IsOptional, IsString } from 'class-validator';

export class AssignEventPlayerDto {
  @IsString()
  playerId!: string;

  @IsOptional()
  @IsString()
  relatedPlayerId?: string;
}
