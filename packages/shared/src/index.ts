export const competitionCodes = ['JUNIOR', 'SENIOR'] as const;

export type CompetitionCode = (typeof competitionCodes)[number];

export const fixtureSequence = [
  { matchNumber: 1, homeTeamNumber: 1, awayTeamNumber: 2 },
  { matchNumber: 2, homeTeamNumber: 3, awayTeamNumber: 4 },
  { matchNumber: 3, homeTeamNumber: 1, awayTeamNumber: 3 },
  { matchNumber: 4, homeTeamNumber: 2, awayTeamNumber: 4 },
  { matchNumber: 5, homeTeamNumber: 1, awayTeamNumber: 4 },
  { matchNumber: 6, homeTeamNumber: 2, awayTeamNumber: 3 }
] as const;
