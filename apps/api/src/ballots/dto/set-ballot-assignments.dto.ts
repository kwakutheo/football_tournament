import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsString, Max, Min, ValidateNested } from 'class-validator';

export class BallotAssignmentInputDto {
  @IsString()
  teamId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(4)
  drawnNumber!: number;
}

export class SetBallotAssignmentsDto {
  @IsArray()
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => BallotAssignmentInputDto)
  assignments!: BallotAssignmentInputDto[];
}
