export interface StandingsTeamInput {
  id: string;
  name: string;
  suburbName: string;
  teamNumber: number | null;
}

export interface ApprovedMatchInput {
  homeTeamId: string;
  awayTeamId: string;
  homeGoals: number;
  awayGoals: number;
}

export interface TieBreakerRulingInput {
  position: number;
  teamIds: string[];
}

export interface StandingRow {
  rank: number;
  teamId: string;
  teamName: string;
  suburbName: string;
  teamNumber: number | null;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  requiresCommitteeDecision: boolean;
  tiedTeamIds: string[];
}

interface TeamStats {
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
}

interface WorkingRow extends StandingRow {
  stats: TeamStats;
}

interface ResolvedGroup {
  teamIds: string[];
  unresolved: boolean;
}

function emptyStats(): TeamStats {
  return { played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, points: 0 };
}

function calculateStats(teamIds: Set<string>, matches: ApprovedMatchInput[]): Map<string, TeamStats> {
  const stats = new Map<string, TeamStats>([...teamIds].map((teamId) => [teamId, emptyStats()]));

  for (const match of matches) {
    if (!teamIds.has(match.homeTeamId) || !teamIds.has(match.awayTeamId) || match.homeTeamId === match.awayTeamId) continue;

    const home = stats.get(match.homeTeamId);
    const away = stats.get(match.awayTeamId);
    if (!home || !away) continue;

    home.played += 1;
    away.played += 1;
    home.goalsFor += match.homeGoals;
    home.goalsAgainst += match.awayGoals;
    away.goalsFor += match.awayGoals;
    away.goalsAgainst += match.homeGoals;

    if (match.homeGoals > match.awayGoals) {
      home.wins += 1;
      home.points += 3;
      away.losses += 1;
    } else if (match.homeGoals < match.awayGoals) {
      away.wins += 1;
      away.points += 3;
      home.losses += 1;
    } else {
      home.draws += 1;
      away.draws += 1;
      home.points += 1;
      away.points += 1;
    }
  }

  return stats;
}

function descendingGroups(teamIds: string[], values: Map<string, number>): string[][] {
  const buckets = new Map<number, string[]>();
  for (const teamId of teamIds) {
    const value = values.get(teamId) ?? 0;
    buckets.set(value, [...(buckets.get(value) ?? []), teamId]);
  }
  return [...buckets.entries()].sort(([left], [right]) => right - left).map(([, ids]) => ids);
}

function overallGoalsGroups(teamIds: string[], overallStats: Map<string, TeamStats>): ResolvedGroup[] {
  return descendingGroups(teamIds, new Map([...overallStats].map(([teamId, stats]) => [teamId, stats.goalsFor])))
    .map((ids) => ({ teamIds: ids, unresolved: ids.length > 1 }));
}

function directMatchGroup(teamIds: string[], matches: ApprovedMatchInput[], overallStats: Map<string, TeamStats>): ResolvedGroup[] {
  const firstTeamId = teamIds[0]!;
  const secondTeamId = teamIds[1]!;
  const directMatch = matches.find((match) => (
    (match.homeTeamId === firstTeamId && match.awayTeamId === secondTeamId) ||
    (match.homeTeamId === secondTeamId && match.awayTeamId === firstTeamId)
  ));

  if (!directMatch || directMatch.homeGoals === directMatch.awayGoals) {
    return overallGoalsGroups(teamIds, overallStats);
  }

  const winner = directMatch.homeGoals > directMatch.awayGoals ? directMatch.homeTeamId : directMatch.awayTeamId;
  const loser = winner === firstTeamId ? secondTeamId : firstTeamId;
  return [{ teamIds: [winner], unresolved: false }, { teamIds: [loser], unresolved: false }];
}

function multiTeamHeadToHeadGroups(teamIds: string[], matches: ApprovedMatchInput[], overallStats: Map<string, TeamStats>): ResolvedGroup[] {
  const miniStats = calculateStats(new Set(teamIds), matches);
  const miniKeys = new Map<string, string[]>();
  for (const teamId of teamIds) {
    const stats = miniStats.get(teamId) ?? emptyStats();
    const key = [stats.points, stats.goalsFor - stats.goalsAgainst, stats.goalsFor].join(':');
    miniKeys.set(key, [...(miniKeys.get(key) ?? []), teamId]);
  }

  const separatedGroups = [...miniKeys.entries()].sort((left, right) => {
    const leftValues = left[0].split(':').map(Number);
    const rightValues = right[0].split(':').map(Number);
    return (rightValues[0] ?? 0) - (leftValues[0] ?? 0) || (rightValues[1] ?? 0) - (leftValues[1] ?? 0) || (rightValues[2] ?? 0) - (leftValues[2] ?? 0);
  }).map(([, ids]) => ids);

  if (separatedGroups.length === 1) {
    return overallGoalsGroups(teamIds, overallStats);
  }

  return separatedGroups.flatMap((ids) => {
    if (ids.length === 1) return [{ teamIds: ids, unresolved: false }];
    return resolveTieGroup(ids, matches, overallStats);
  });
}

function resolveTieGroup(teamIds: string[], matches: ApprovedMatchInput[], overallStats: Map<string, TeamStats>): ResolvedGroup[] {
  if (teamIds.length === 2) return directMatchGroup(teamIds, matches, overallStats);
  return multiTeamHeadToHeadGroups(teamIds, matches, overallStats);
}

function primaryGroups(rows: WorkingRow[]): string[][] {
  const buckets = new Map<string, string[]>();
  for (const row of rows) {
    const key = [row.points, row.goalDifference].join(':');
    buckets.set(key, [...(buckets.get(key) ?? []), row.teamId]);
  }
  return [...buckets.entries()].sort((left, right) => {
    const leftValues = left[0].split(':').map(Number);
    const rightValues = right[0].split(':').map(Number);
    return (rightValues[0] ?? 0) - (leftValues[0] ?? 0) || (rightValues[1] ?? 0) - (leftValues[1] ?? 0);
  }).map(([, ids]) => ids);
}

export function applyTieBreakerRulings(rows: StandingRow[], rulings: TieBreakerRulingInput[]): StandingRow[] {
  const resolvedRows = [...rows];

  for (const ruling of rulings) {
    const unresolvedGroup = resolvedRows.filter((row) => (
      row.requiresCommitteeDecision &&
      row.rank === ruling.position &&
      row.tiedTeamIds.length === ruling.teamIds.length &&
      row.tiedTeamIds.every((teamId) => ruling.teamIds.includes(teamId))
    ));
    if (unresolvedGroup.length !== ruling.teamIds.length) continue;

    const rowsByTeamId = new Map(unresolvedGroup.map((row) => [row.teamId, row]));
    ruling.teamIds.forEach((teamId, index) => {
      const row = rowsByTeamId.get(teamId);
      if (!row) return;
      const rowIndex = resolvedRows.findIndex((candidate) => candidate.teamId === teamId);
      resolvedRows[rowIndex] = {
        ...row,
        rank: ruling.position + index,
        requiresCommitteeDecision: false,
        tiedTeamIds: []
      };
    });
  }

  return resolvedRows.sort((left, right) => left.rank - right.rank);
}

export function calculateStandings(teams: StandingsTeamInput[], matches: ApprovedMatchInput[], rulings: TieBreakerRulingInput[] = []): StandingRow[] {
  const teamIds = new Set(teams.map(({ id }) => id));
  const overallStats = calculateStats(teamIds, matches);
  const rows: WorkingRow[] = teams.map((team) => {
    const stats = overallStats.get(team.id) ?? emptyStats();
    return {
      rank: 0,
      teamId: team.id,
      teamName: team.name,
      suburbName: team.suburbName,
      teamNumber: team.teamNumber,
      played: stats.played,
      wins: stats.wins,
      draws: stats.draws,
      losses: stats.losses,
      goalsFor: stats.goalsFor,
      goalsAgainst: stats.goalsAgainst,
      goalDifference: stats.goalsFor - stats.goalsAgainst,
      points: stats.points,
      requiresCommitteeDecision: false,
      tiedTeamIds: [],
      stats
    };
  });

  if (rows.every((row) => row.played === 0)) {
    const alphabeticalRows = [...rows]
      .sort((left, right) => left.teamName.localeCompare(right.teamName, undefined, { sensitivity: 'base' }) || left.teamId.localeCompare(right.teamId))
      .map((row, index) => ({
        ...row,
        rank: index + 1
      }))
      .map(({ stats, ...row }) => row);
    return applyTieBreakerRulings(alphabeticalRows, rulings);
  }

  const resolvedGroups = primaryGroups(rows).flatMap((teamGroup) => {
    if (teamGroup.length === 1) return [{ teamIds: teamGroup, unresolved: false }];
    return resolveTieGroup(teamGroup, matches, overallStats);
  });

  const rowByTeamId = new Map(rows.map((row) => [row.teamId, row]));
  const result: WorkingRow[] = [];
  let position = 0;
  for (const group of resolvedGroups) {
    const rank = position + 1;
    for (const teamId of group.teamIds) {
      const row = rowByTeamId.get(teamId);
      if (!row) continue;
      row.rank = rank;
      row.requiresCommitteeDecision = group.unresolved;
      row.tiedTeamIds = group.unresolved ? [...group.teamIds] : [];
      result.push(row);
    }
    position += group.teamIds.length;
  }

  return applyTieBreakerRulings(result.map(({ stats, ...row }) => row), rulings);
}
