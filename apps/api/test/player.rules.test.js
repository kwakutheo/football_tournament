const assert = require('node:assert/strict');
const test = require('node:test');
const { ensureOutsidePlayerLimit, ensureSameSuburb } = require('../dist/players/player.rules');

test('three outside-Otwetiri players are allowed but a fourth is rejected', () => {
  assert.doesNotThrow(() => ensureOutsidePlayerLimit(true, 2));
  assert.throws(() => ensureOutsidePlayerLimit(true, 3), /maximum of three/);
  assert.doesNotThrow(() => ensureOutsidePlayerLimit(false, 3));
});

test('a player may represent Junior and Senior teams from the same suburb', () => {
  assert.doesNotThrow(() => ensureSameSuburb('Center', [{ suburbName: 'center' }]));
});

test('a player cannot represent teams from different suburbs', () => {
  assert.throws(() => ensureSameSuburb('Center', [{ suburbName: 'New Town' }]), /two different suburbs/);
});
