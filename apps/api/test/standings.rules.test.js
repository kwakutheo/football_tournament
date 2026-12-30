const assert = require('node:assert/strict');
const test = require('node:test');
const { calculateStandings } = require('../dist/standings/standings.rules');

const teams = [
  { id: 'team-a', name: 'Team A', suburbName: 'Suburb A', teamNumber: 1 },
  { id: 'team-b', name: 'Team B', suburbName: 'Suburb B', teamNumber: 2 },
  { id: 'team-c', name: 'Team C', suburbName: 'Suburb C', teamNumber: 3 },
  { id: 'team-d', name: 'Team D', suburbName: 'Suburb D', teamNumber: 4 }
];

test('teams without played matches are alphabetized with sequential positions', () => {
  const rows = calculateStandings([
    { id: 'team-c', name: 'Center Team', suburbName: 'Center', teamNumber: 1 },
    { id: 'team-a', name: 'Abrenpong Team', suburbName: 'Abrenpong', teamNumber: 3 },
    { id: 'team-d', name: 'New Town Team', suburbName: 'New Town', teamNumber: 4 },
    { id: 'team-b', name: 'Ayigbe Town Team', suburbName: 'Ayigbe Town', teamNumber: 2 }
  ], []);

  assert.deepEqual(rows.map(({ teamName, rank }) => [teamName, rank]), [
    ['Abrenpong Team', 1],
    ['Ayigbe Town Team', 2],
    ['Center Team', 3],
    ['New Town Team', 4]
  ]);
  assert.ok(rows.every(({ requiresCommitteeDecision, tiedTeamIds }) => !requiresCommitteeDecision && tiedTeamIds.length === 0));
});

test('two tied teams are separated by their direct match winner', () => {
  const rows = calculateStandings(teams, [
    { homeTeamId: 'team-a', awayTeamId: 'team-b', homeGoals: 1, awayGoals: 0 },
    { homeTeamId: 'team-b', awayTeamId: 'team-d', homeGoals: 1, awayGoals: 0 }
  ]);

  assert.equal(rows[0].teamId, 'team-a');
  assert.equal(rows[1].teamId, 'team-b');
  assert.equal(rows[0].requiresCommitteeDecision, false);
  assert.equal(rows[1].requiresCommitteeDecision, false);
});

test('two tied teams with a drawn direct match proceed to overall goals scored', () => {
  const rows = calculateStandings(teams, [
    { homeTeamId: 'team-a', awayTeamId: 'team-b', homeGoals: 1, awayGoals: 1 },
    { homeTeamId: 'team-a', awayTeamId: 'team-c', homeGoals: 3, awayGoals: 1 },
    { homeTeamId: 'team-b', awayTeamId: 'team-d', homeGoals: 2, awayGoals: 0 }
  ]);

  assert.equal(rows[0].teamId, 'team-a');
  assert.equal(rows[1].teamId, 'team-b');
  assert.equal(rows[0].requiresCommitteeDecision, false);
  assert.equal(rows[1].requiresCommitteeDecision, false);
});

test('three tied teams are separated by mini-league points', () => {
  const rows = calculateStandings(teams, [
    { homeTeamId: 'team-a', awayTeamId: 'team-b', homeGoals: 1, awayGoals: 0 },
    { homeTeamId: 'team-a', awayTeamId: 'team-c', homeGoals: 0, awayGoals: 0 },
    { homeTeamId: 'team-b', awayTeamId: 'team-c', homeGoals: 2, awayGoals: 0 },
    { homeTeamId: 'team-c', awayTeamId: 'team-d', homeGoals: 3, awayGoals: 0 },
    { homeTeamId: 'team-b', awayTeamId: 'team-d', homeGoals: 0, awayGoals: 0 }
  ]);

  assert.deepEqual(rows.slice(0, 3).map(({ teamId }) => teamId), ['team-a', 'team-b', 'team-c']);
});

test('three tied teams are separated by mini-league goal difference', () => {
  const rows = calculateStandings(teams, [
    { homeTeamId: 'team-a', awayTeamId: 'team-b', homeGoals: 1, awayGoals: 0 },
    { homeTeamId: 'team-b', awayTeamId: 'team-c', homeGoals: 2, awayGoals: 0 },
    { homeTeamId: 'team-c', awayTeamId: 'team-a', homeGoals: 4, awayGoals: 0 },
    { homeTeamId: 'team-a', awayTeamId: 'team-d', homeGoals: 6, awayGoals: 0 },
    { homeTeamId: 'team-b', awayTeamId: 'team-d', homeGoals: 2, awayGoals: 0 },
    { homeTeamId: 'team-c', awayTeamId: 'team-d', homeGoals: 1, awayGoals: 0 }
  ]);

  assert.deepEqual(rows.slice(0, 3).map(({ teamId }) => teamId), ['team-c', 'team-b', 'team-a']);
});

test('three tied teams are separated by mini-league goals scored', () => {
  const rows = calculateStandings(teams, [
    { homeTeamId: 'team-a', awayTeamId: 'team-b', homeGoals: 1, awayGoals: 1 },
    { homeTeamId: 'team-b', awayTeamId: 'team-c', homeGoals: 2, awayGoals: 2 },
    { homeTeamId: 'team-c', awayTeamId: 'team-a', homeGoals: 3, awayGoals: 3 }
  ]);

  assert.deepEqual(rows.slice(0, 3).map(({ teamId }) => teamId), ['team-c', 'team-a', 'team-b']);
});

test('an unresolved tie shares a position and requires committee decision', () => {
  const rows = calculateStandings(teams, [
    { homeTeamId: 'team-a', awayTeamId: 'team-b', homeGoals: 0, awayGoals: 0 },
    { homeTeamId: 'team-a', awayTeamId: 'team-c', homeGoals: 1, awayGoals: 0 },
    { homeTeamId: 'team-b', awayTeamId: 'team-d', homeGoals: 1, awayGoals: 0 }
  ]);

  const tiedRows = rows.filter(({ teamId }) => ['team-a', 'team-b'].includes(teamId));
  assert.equal(tiedRows[0].rank, tiedRows[1].rank);
  assert.ok(tiedRows.every(({ requiresCommitteeDecision }) => requiresCommitteeDecision));
  assert.deepEqual(tiedRows[0].tiedTeamIds.sort(), ['team-a', 'team-b']);
});

test('a committee ruling applies an official order to an unresolved tie', () => {
  const matches = [
    { homeTeamId: 'team-a', awayTeamId: 'team-b', homeGoals: 0, awayGoals: 0 },
    { homeTeamId: 'team-a', awayTeamId: 'team-c', homeGoals: 1, awayGoals: 0 },
    { homeTeamId: 'team-b', awayTeamId: 'team-d', homeGoals: 1, awayGoals: 0 }
  ];

  const rows = calculateStandings(teams, matches, [{ position: 1, teamIds: ['team-b', 'team-a'] }]);

  assert.deepEqual(rows.slice(0, 2).map(({ teamId, rank, requiresCommitteeDecision, tiedTeamIds }) => ({ teamId, rank, requiresCommitteeDecision, tiedTeamIds })), [
    { teamId: 'team-b', rank: 1, requiresCommitteeDecision: false, tiedTeamIds: [] },
    { teamId: 'team-a', rank: 2, requiresCommitteeDecision: false, tiedTeamIds: [] }
  ]);
});
