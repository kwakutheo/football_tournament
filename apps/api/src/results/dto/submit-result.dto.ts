import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class SubmitResultDto {
  @IsOptional()
  @IsBoolean()
  allowIncompleteStats?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  overrideReason?: string;
}
