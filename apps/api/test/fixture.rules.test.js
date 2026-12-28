const assert = require('node:assert/strict');
const test = require('node:test');
const { buildOfficialFixtures } = require('../dist/fixtures/fixture.rules');

test('fixture generation follows the official six-match sequence', () => {
  const fixtures = buildOfficialFixtures([
    { id: 'team-3', teamNumber: 3 },
    { id: 'team-1', teamNumber: 1 },
    { id: 'team-4', teamNumber: 4 },
    { id: 'team-2', teamNumber: 2 }
  ]);

  assert.deepEqual(fixtures, [
    { matchNumber: 1, homeTeamId: 'team-1', awayTeamId: 'team-2' },
    { matchNumber: 2, homeTeamId: 'team-3', awayTeamId: 'team-4' },
    { matchNumber: 3, homeTeamId: 'team-1', awayTeamId: 'team-3' },
    { matchNumber: 4, homeTeamId: 'team-2', awayTeamId: 'team-4' },
    { matchNumber: 5, homeTeamId: 'team-1', awayTeamId: 'team-4' },
    { matchNumber: 6, homeTeamId: 'team-2', awayTeamId: 'team-3' }
  ]);
});

test('fixture generation rejects incomplete or duplicate ballot numbers', () => {
  assert.throws(
    () => buildOfficialFixtures([
      { id: 'team-1', teamNumber: 1 },
      { id: 'team-2', teamNumber: 2 },
      { id: 'team-3', teamNumber: 3 }
    ]),
    /Exactly four teams/
  );
  assert.throws(
    () => buildOfficialFixtures([
      { id: 'team-1', teamNumber: 1 },
      { id: 'team-2', teamNumber: 2 },
      { id: 'team-3', teamNumber: 3 },
      { id: 'team-4', teamNumber: 3 }
    ]),
    /unique ballot numbers/
  );
});
