import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { createGateway, sandboxProvider } from '../services/gateway.mjs';
import { fixture, newSandboxAccounts, openLocalPostgres } from '../services/local-postgres.mjs';

let store;
let gateway;
let origin;
const accounts = newSandboxAccounts();

before(async () => {
  store = await openLocalPostgres();
  gateway = createGateway(sandboxProvider(store, accounts));
  gateway.listen(0, '127.0.0.1');
  await once(gateway, 'listening');
  origin = `http://127.0.0.1:${gateway.address().port}`;
});

after(async () => {
  if (gateway?.listening) await new Promise((resolve) => gateway.close(resolve));
  await store?.db.close();
});

async function request(path, { token, payload } = {}) {
  const headers = {};
  if (token) headers.authorization = 'Bearer ' + token;
  if (payload) headers['content-type'] = 'application/json';
  const response = await fetch(origin + path, {
    method: payload ? 'POST' : 'GET', headers, body: payload ? JSON.stringify(payload) : undefined,
  });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return { status: response.status, body: await response.json() };
}

function signIn(index, platform) {
  const { email, password } = accounts[index];
  return request('/auth/sign-in', { payload: { email, password, platform } });
}

test('platform-bound sessions deny cross-entry access and logout clears the token', async () => {
  assert.equal((await request('/factory')).status, 401);
  assert.equal((await signIn(0, 'access')).status, 403);
  assert.equal((await signIn(3, 'factory')).status, 403);
  const login = await signIn(3, 'access');
  assert.equal(login.status, 200);
  const token = login.body.token;
  assert.equal((await request('/factory', { token })).status, 403);
  assert.equal((await request('/access', { token })).status, 200);
  assert.equal((await request('/auth/sign-out', { token, payload: {} })).status, 200);
  assert.equal((await request('/access', { token })).status, 401);
});

test('API validates idempotency keys and persists authorized RFQ across fresh reads', async () => {
  const { body: login } = await signIn(0, 'factory');
  const { token } = login;
  const url = '/factory/product/' + fixture.product;
  assert.equal((await request('/factory/product/' + randomUUID(), { token })).status, 404);
  assert.equal((await request(url, { token, payload: { command: 'start', version: 0, key: 'invalid' } })).status, 422);
  const command = { command: 'start', version: 0, key: randomUUID() };
  const opened = await request(url, { token, payload: command });
  assert.equal(opened.status, 200);
  assert.deepEqual(await request(url, { token, payload: command }), opened);
  const premature = await request(url, { token, payload: { command: 'complete', version: 1, key: randomUUID() } });
  assert.equal(premature.status, 409);
  assert.equal(premature.body.code, 'rfq_required');
  const intake = await request(url, { token,
    payload: { command: 'record_rfq', reference: 'SYN-441', description: 'Synthetic lettering job' } });
  assert.equal(intake.status, 200);
  const fresh = await request(url, { token });
  assert.equal(fresh.body.rfq.reference, 'SYN-441');
  assert.equal(fresh.body.version, 2);
});
