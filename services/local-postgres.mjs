import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const migration = new URL('../supabase/migrations/20261214000001_core.sql', import.meta.url);
const seed = new URL('../supabase/seed/local-sandbox.sql', import.meta.url);

export const fixture = Object.freeze({
  sales: '10000000-0000-4000-8000-000000000001',
  designer: '10000000-0000-4000-8000-000000000002',
  reviewer: '10000000-0000-4000-8000-000000000003',
  security: '10000000-0000-4000-8000-000000000004',
  project: '20000000-0000-4000-8000-000000000001',
  product: '30000000-0000-4000-8000-000000000001',
  secondProduct: '30000000-0000-4000-8000-000000000002',
  thirdProduct: '30000000-0000-4000-8000-000000000003',
});

const authHarness = `
  create role anon;
  create role authenticated;
  create schema auth;
  create table auth.users(id uuid primary key);
  create function auth.jwt() returns jsonb language sql stable as
    'select coalesce(nullif(current_setting(''request.jwt.claims'', true), ''''), ''{}'')::jsonb';
  create function auth.uid() returns uuid language sql stable as
    'select nullif(auth.jwt() ->> ''sub'', '''')::uuid';
  grant usage on schema auth to authenticated, anon;
`;

const functions = {
  sfms_factory: [],
  sfms_product: ['p_id'],
  sfms_create_project: ['p_name', 'p_subproject', 'p_product', 'p_key'],
  sfms_transition: ['p_id', 'p_command', 'p_version', 'p_key'],
  sfms_evidence: ['p_id', 'p_command', 'p_reference', 'p_description', 'p_width', 'p_height', 'p_revision', 'p_key'],
  sfms_access: [],
  sfms_simulate: ['p_user', 'p_project', 'p_product', 'p_stage', 'p_action', 'p_category'],
  sfms_membership: ['p_user', 'p_project', 'p_grant'],
};

export async function withIdentity(db, identity, operation) {
  return db.transaction(async (transaction) => {
    await transaction.exec('set local role authenticated');
    const claims = JSON.stringify({ sub: identity.id, aal: identity.aal ?? 'aal1' });
    await transaction.query("select set_config('request.jwt.claims', $1, true)", [claims]);
    return operation(transaction);
  });
}

export async function openLocalPostgres(path) {
  const db = await PGlite.create(path);
  try {
    const schema = await readFile(migration, 'utf8');
    const fingerprint = createHash('sha256').update(schema.replaceAll('\r\n', '\n')).digest('hex');
    const [{ installed }] = (await db.query("select to_regclass('sfms.projects') is not null as installed")).rows;
    if (!installed) {
      const syntheticRecords = await readFile(seed, 'utf8');
      await db.transaction(async (transaction) => {
        await transaction.exec(authHarness);
        await transaction.exec(schema);
        await transaction.exec(syntheticRecords);
        await transaction.exec('create table sfms.sandbox_schema(fingerprint text primary key)');
        await transaction.query('insert into sfms.sandbox_schema values($1)', [fingerprint]);
      });
    } else {
      const [{ tracked }] = (await db.query("select to_regclass('sfms.sandbox_schema') is not null as tracked")).rows;
      const installedSchema = tracked ? (await db.query('select fingerprint from sfms.sandbox_schema')).rows : [];
      if (installedSchema.length !== 1 || installedSchema[0].fingerprint !== fingerprint) {
        throw new Error('Sandbox schema differs from this checkout. Preserve the old directory and choose a separate SFMS_LOCAL_PATH.');
      }
    }
    return {
      db,
      async rpc(identity, name, parameters = {}) {
        const keys = functions[name];
        if (!keys) throw new Error('Unknown database operation');
        const values = keys.map((key) => parameters[key] ?? null);
        const placeholders = keys.map((_, index) => '$' + (index + 1)).join(', ');
        return withIdentity(db, identity, async (transaction) => {
          const result = await transaction.query(`select public.${name}(${placeholders}) as value`, values);
          return result.rows[0].value;
        });
      },
    };
  } catch (error) {
    await db.close();
    throw error;
  }
}

export function newSandboxAccounts() {
  return ['sales', 'designer', 'reviewer', 'security'].map((role) => ({
    email: `${role}@sfms.example.invalid`,
    password: randomBytes(18).toString('base64url'),
    identity: { id: fixture[role], aal: role === 'security' ? 'aal2' : 'aal1' },
  }));
}
