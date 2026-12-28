import { BadRequestException } from '@nestjs/common';

export interface FixtureTeam {
  id: string;
  teamNumber: number | null;
}

export interface OfficialFixture {
  matchNumber: number;
  homeTeamId: string;
  awayTeamId: string;
}

const officialFixtureSequence = [
  [1, 2],
  [3, 4],
  [1, 3],
  [2, 4],
  [1, 4],
  [2, 3]
] as const;

export function buildOfficialFixtures(teams: FixtureTeam[]): OfficialFixture[] {
  if (teams.length !== 4) {
    throw new BadRequestException('Exactly four teams are required before generating fixtures');
  }

  const teamsByNumber = new Map<number, FixtureTeam>();
  for (const team of teams) {
    if (!team.teamNumber || team.teamNumber < 1 || team.teamNumber > 4 || teamsByNumber.has(team.teamNumber)) {
      throw new BadRequestException('All four teams must have unique ballot numbers from 1 to 4');
    }
    teamsByNumber.set(team.teamNumber, team);
  }

  return officialFixtureSequence.map(([homeNumber, awayNumber], index) => {
    const homeTeam = teamsByNumber.get(homeNumber);
    const awayTeam = teamsByNumber.get(awayNumber);
    if (!homeTeam || !awayTeam || homeTeam.id === awayTeam.id) {
      throw new BadRequestException('Fixture teams could not be resolved from the confirmed ballot');
    }
    return {
      matchNumber: index + 1,
      homeTeamId: homeTeam.id,
      awayTeamId: awayTeam.id
    };
  });
}
