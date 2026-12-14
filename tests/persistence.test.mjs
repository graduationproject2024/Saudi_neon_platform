import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fixture, openLocalPostgres } from '../services/local-postgres.mjs';

test('embedded PostgreSQL reopens persisted state and rejects a mismatched migration fingerprint', async (t) => {
  const tempRoot = await realpath(tmpdir());
  const path = await mkdtemp(join(tempRoot, 'sfms-persistence-'));
  t.after(async () => {
    const target = await realpath(path);
    if (dirname(target) === tempRoot && basename(target).startsWith('sfms-persistence-')) {
      await rm(target, { recursive: true, maxRetries: 3 });
    }
  });
  const identity = { id: fixture.sales };
  const database = await openLocalPostgres(path);
  const created = await database.rpc(identity, 'sfms_create_project', {
    p_name: 'Synthetic persistence check', p_subproject: 'Central Branch', p_product: 'Facade', p_key: randomUUID(),
  });
  await database.db.close();
  const reopened = await openLocalPostgres(path);
  try {
    assert.equal((await reopened.rpc(identity, 'sfms_product', { p_id: created.productId })).name, 'Facade');
    await reopened.db.exec("update sfms.sandbox_schema set fingerprint = 'old-synthetic-migration'");
  } finally {
    await reopened.db.close();
  }
  await assert.rejects(openLocalPostgres(path), /Sandbox schema differs from this checkout/);
});
