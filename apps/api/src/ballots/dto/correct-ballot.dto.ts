import { IsNotEmpty, IsString } from 'class-validator';
import { SetBallotAssignmentsDto } from './set-ballot-assignments.dto';

export class CorrectBallotDto extends SetBallotAssignmentsDto {
  @IsString()
  @IsNotEmpty()
  reason!: string;
}
