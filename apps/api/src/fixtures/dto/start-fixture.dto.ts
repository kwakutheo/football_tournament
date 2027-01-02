import { IsBoolean, IsOptional } from 'class-validator';

export class StartFixtureDto {
  @IsOptional()
  @IsBoolean()
  allowWithoutLineups?: boolean;
}
