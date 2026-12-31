const assert = require('node:assert/strict');
const test = require('node:test');
const { calculateAutomaticMinutes, toMatchMinute } = require('../dist/match-events/match-minutes.rules');

const lineups = [
  { playerId: 'starter-1', role: 'STARTER' },
  { playerId: 'starter-2', role: 'STARTER' },
  { playerId: 'substitute-1', role: 'SUBSTITUTE' },
  { playerId: 'substitute-2', role: 'SUBSTITUTE' }
];

test('automatic minutes gives starters the full match and unused substitutes zero', () => {
  const minutes = calculateAutomaticMinutes(lineups, []);

  assert.equal(minutes.get('starter-1'), 50);
  assert.equal(minutes.get('starter-2'), 50);
  assert.equal(minutes.get('substitute-1'), 0);
});

test('automatic minutes calculates first-half substitutions', () => {
  const minutes = calculateAutomaticMinutes(lineups, [{
    type: 'SUBSTITUTION',
    playerId: 'substitute-1',
    relatedPlayerId: 'starter-1',
    period: 'FIRST_HALF',
    minute: 10,
    addedTime: 0
  }]);

  assert.equal(minutes.get('starter-1'), 10);
  assert.equal(minutes.get('substitute-1'), 40);
});

test('automatic minutes calculates second-half substitutions and added time', () => {
  const minutes = calculateAutomaticMinutes(lineups, [{
    type: 'SUBSTITUTION',
    playerId: 'substitute-1',
    relatedPlayerId: 'starter-1',
    period: 'SECOND_HALF',
    minute: 5,
    addedTime: 0
  }]);

  assert.equal(minutes.get('starter-1'), 30);
  assert.equal(minutes.get('substitute-1'), 20);
  assert.equal(toMatchMinute('FIRST_HALF', 25, 2), 27);
  assert.equal(toMatchMinute('SECOND_HALF', 22, 0), 47);
  assert.equal(toMatchMinute('SECOND_HALF', 25, 2), 52);
});

test('automatic minutes supports a substitute leaving later', () => {
  const minutes = calculateAutomaticMinutes(lineups, [
    {
      type: 'SUBSTITUTION',
      playerId: 'substitute-1',
      relatedPlayerId: 'starter-1',
      period: 'FIRST_HALF',
      minute: 10,
      addedTime: 0
    },
    {
      type: 'SUBSTITUTION',
      playerId: 'substitute-2',
      relatedPlayerId: 'substitute-1',
      period: 'SECOND_HALF',
      minute: 5,
      addedTime: 0
    }
  ]);

  assert.equal(minutes.get('starter-1'), 10);
  assert.equal(minutes.get('substitute-1'), 20);
  assert.equal(minutes.get('substitute-2'), 20);
});

test('automatic minutes stop a player at a red card', () => {
  const minutes = calculateAutomaticMinutes(lineups, [{
    type: 'RED_CARD',
    playerId: 'starter-1',
    relatedPlayerId: null,
    period: 'SECOND_HALF',
    minute: 10,
    addedTime: 0
  }]);

  assert.equal(minutes.get('starter-1'), 35);
  assert.equal(minutes.get('starter-2'), 50);
});
