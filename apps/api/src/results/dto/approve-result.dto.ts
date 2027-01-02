import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class ApproveResultDto {
  @IsOptional()
  @IsBoolean()
  overrideIncompleteStats?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  overrideReason?: string;
}
