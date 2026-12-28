const assert = require('node:assert/strict');
const test = require('node:test');
const { RolesGuard } = require('../dist/auth/roles.guard');

function createContext(roles) {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({
      getRequest: () => ({ user: { roles } })
    })
  };
}

test('RolesGuard allows access when no roles are required', () => {
  const reflector = { getAllAndOverride: () => undefined };
  const guard = new RolesGuard(reflector);

  assert.equal(guard.canActivate(createContext([])), true);
});

test('RolesGuard allows a user with one of the required roles', () => {
  const reflector = { getAllAndOverride: () => ['COMMITTEE_ADMIN', 'SUPER_ADMIN'] };
  const guard = new RolesGuard(reflector);

  assert.equal(guard.canActivate(createContext(['COMMITTEE_ADMIN'])), true);
});

test('RolesGuard denies a user without a required role', () => {
  const reflector = { getAllAndOverride: () => ['SUPER_ADMIN'] };
  const guard = new RolesGuard(reflector);

  assert.equal(guard.canActivate(createContext(['RESULT_RECORDER'])), false);
});
