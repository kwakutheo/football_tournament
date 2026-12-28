const assert = require('node:assert/strict');
const test = require('node:test');
const { validateAssignmentValues } = require('../dist/ballots/ballot.rules');

const completeAssignments = [
  { teamId: 'team-1', drawnNumber: 1 },
  { teamId: 'team-2', drawnNumber: 2 },
  { teamId: 'team-3', drawnNumber: 3 },
  { teamId: 'team-4', drawnNumber: 4 }
];

test('ballot rules accept a complete unique assignment', () => {
  assert.doesNotThrow(() => validateAssignmentValues(completeAssignments, true));
});

test('ballot rules reject duplicate teams and numbers', () => {
  assert.throws(
    () => validateAssignmentValues([{ teamId: 'team-1', drawnNumber: 1 }, { teamId: 'team-1', drawnNumber: 2 }]),
    /only one ballot number/
  );
  assert.throws(
    () => validateAssignmentValues([{ teamId: 'team-1', drawnNumber: 1 }, { teamId: 'team-2', drawnNumber: 1 }]),
    /assigned only once/
  );
});

test('ballot rules reject incomplete confirmation and out-of-range numbers', () => {
  assert.throws(() => validateAssignmentValues([{ teamId: 'team-1', drawnNumber: 1 }], true), /must assign numbers/);
  assert.throws(() => validateAssignmentValues([{ teamId: 'team-1', drawnNumber: 5 }]), /between 1 and 4/);
});
