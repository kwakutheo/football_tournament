import { BadRequestException } from '@nestjs/common';

export interface BallotAssignmentValue {
  teamId: string;
  drawnNumber: number;
}

export function validateAssignmentValues(assignments: BallotAssignmentValue[], requireComplete = false): void {
  const teamIds = new Set<string>();
  const numbers = new Set<number>();

  for (const assignment of assignments) {
    if (assignment.drawnNumber < 1 || assignment.drawnNumber > 4) {
      throw new BadRequestException('Ballot numbers must be between 1 and 4');
    }
    if (teamIds.has(assignment.teamId)) {
      throw new BadRequestException('A team can receive only one ballot number');
    }
    if (numbers.has(assignment.drawnNumber)) {
      throw new BadRequestException('A ballot number can be assigned only once');
    }
    teamIds.add(assignment.teamId);
    numbers.add(assignment.drawnNumber);
  }

  if (requireComplete && (assignments.length !== 4 || numbers.size !== 4)) {
    throw new BadRequestException('A ballot must assign numbers 1, 2, 3, and 4 before confirmation');
  }
}
