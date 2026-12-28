const assert = require('node:assert/strict');
const test = require('node:test');
const { HealthService } = require('../dist/health/health.service');

test('HealthService reports a connected database when the query succeeds', async () => {
  const prisma = { $queryRaw: async () => [{ result: 1 }] };
  const service = new HealthService(prisma);
  const result = await service.getHealth();

  assert.deepEqual(result.status, 'ok');
  assert.deepEqual(result.database, 'connected');
});

test('HealthService reports a degraded service when the database query fails', async () => {
  const prisma = { $queryRaw: async () => { throw new Error('database unavailable'); } };
  const service = new HealthService(prisma);
  const result = await service.getHealth();

  assert.deepEqual(result.status, 'degraded');
  assert.deepEqual(result.database, 'unavailable');
});
