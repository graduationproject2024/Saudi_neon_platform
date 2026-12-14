import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  credentials, HttpError, invalid, membershipInput, productCommand, projectInput, rpcError, simulationInput, uuid,
} from './http-contract.mjs';
import { newSandboxAccounts, openLocalPostgres } from './local-postgres.mjs';
import { supabaseProvider } from './supabase.mjs';

const MAX_BODY = 16384;
const SESSION_TTL = 45 * 60;
const WINDOW = 60_000;
const signer = (value) => createHash('sha256').update(value).digest();

function sandboxProvider(postgres, accounts) {
  return {
    async signIn({ email, password }) {
      const account = accounts.find((candidate) => candidate.email === email);
      const passwordMatches = timingSafeEqual(signer(password), signer(account?.password ?? 'unmatched'));
      if (!account || !passwordMatches) throw new HttpError(401, 'login_failed');
      return account.identity;
    },
    rpc: postgres.rpc,
  };
}

async function readBody(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] ?? '')) {
    throw new HttpError(415, 'invalid_input');
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.byteLength;
    if (size > MAX_BODY) throw new HttpError(413, 'invalid_input');
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw invalid(); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid();
  return body;
}

function writeResponse(response, status, body) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  });
  response.end(JSON.stringify(body));
}

const routeSpecifications = {
  'GET /factory': ['factory', 'sfms_factory', () => ({})],
  'POST /factory/project': ['factory', 'sfms_create_project', projectInput],
  'GET /access': ['access', 'sfms_access', () => ({})],
  'POST /access/simulate': ['access', 'sfms_simulate', simulationInput],
  'POST /access/membership': ['access', 'sfms_membership', membershipInput],
};

export function createGateway(provider) {
  const sessions = new Map();
  const attempts = new Map();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [token, session] of sessions) if (session.expiresAt <= now) sessions.delete(token);
    for (const [email, window] of attempts) if (window.until <= now) attempts.delete(email);
  }, WINDOW).unref();

  function getSession(token, platform) {
    const session = sessions.get(token);
    if (!session || session.expiresAt <= Date.now()) throw new HttpError(401, 'session_required');
    if (platform && platform !== session.platform) throw new HttpError(403, 'permission_required');
    return session;
  }

  const server = createServer({ requestTimeout: 12000 }, async (request, response) => {
    try {
      const path = new URL(request.url, 'http://127.0.0.1').pathname;
      const method = request.method;
      if (method === 'GET' && path === '/health') return writeResponse(response, 200, { ok: true });
      if (method === 'POST' && path === '/auth/sign-in') {
        const login = credentials(await readBody(request));
        const now = Date.now();
        if (!attempts.has(login.email) && attempts.size >= 2048) throw new HttpError(429, 'rate_limited');
        let window = attempts.get(login.email);
        if (!window || window.until <= now) window = { until: now + WINDOW, count: 0 };
        if (++window.count > 10 || sessions.size >= 2048) throw new HttpError(429, 'rate_limited');
        attempts.set(login.email, window);
        const identity = await provider.signIn(login);
        const entry = await provider.rpc(identity, login.platform === 'access' ? 'sfms_access' : 'sfms_factory', {});
        const token = randomBytes(32).toString('base64url');
        const expiresIn = Math.min(identity.expiresIn ?? SESSION_TTL, SESSION_TTL);
        sessions.set(token, { identity, platform: login.platform, expiresAt: now + expiresIn * 1000 });
        return writeResponse(response, 200, { token, name: entry.name, expiresIn });
      }
      const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.authorization ?? '')?.[1];
      if (path === '/auth/sign-out' && method === 'POST') {
        sessions.delete(token);
        return writeResponse(response, 200, { ok: true });
      }
      const route = routeSpecifications[`${method} ${path}`];
      if (route) {
        const [platform, fn, transform] = route;
        const session = getSession(token, platform);
        const args = transform(method === 'POST' ? await readBody(request) : {});
        const result = await provider.rpc(session.identity, fn, args);
        return writeResponse(response, 200, result);
      }
      const productMatch = /^\/factory\/product\/([^/]+)$/.exec(path);
      if (productMatch && ['GET', 'POST'].includes(method)) {
        const session = getSession(token, 'factory');
        const id = uuid(productMatch[1]);
        const [fn, args] = method === 'GET' ? ['sfms_product', { p_id: id }]
          : productCommand(id, await readBody(request));
        const result = await provider.rpc(session.identity, fn, args);
        return writeResponse(response, 200, result);
      }
      return writeResponse(response, 404, { code: 'not_found', error: 'not_found' });
    } catch (error) {
      const failure = rpcError(error);
      if (!response.destroyed) writeResponse(response, failure.status, { code: failure.code, error: failure.code });
      if (failure.status === 500) console.error('Unexpected gateway or database failure.');
    }
  });
  server.on('close', () => clearInterval(cleanup));
  return server;
}

export { sandboxProvider };

async function startGateway() {
  const mode = process.argv.includes('--local') ? 'local' : process.env.SFMS_MODE;
  const port = Number(process.env.SFMS_PORT ?? 4100);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid gateway port');
  let provider;
  let postgres;
  let exportPath;
  let accounts;
  if (mode === 'local' && process.env.NODE_ENV !== 'production') {
    const path = resolve(process.env.SFMS_LOCAL_PATH ?? 'local-data/sfms');
    exportPath = resolve(process.env.SFMS_SANDBOX_CREDENTIALS ?? 'local-data/sandbox-credentials.json');
    await mkdir(dirname(path), { recursive: true });
    await mkdir(dirname(exportPath), { recursive: true });
    postgres = await openLocalPostgres(path);
    accounts = newSandboxAccounts();
    provider = sandboxProvider(postgres, accounts);
  } else if (mode === 'supabase') {
    provider = supabaseProvider({ url: process.env.SUPABASE_URL, publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY });
  } else {
    throw new Error('Choose local development or a configured Supabase environment');
  }
  const server = createGateway(provider);
  await new Promise((accept, reject) => server.listen(port, '127.0.0.1', accept).once('error', reject));
  if (exportPath) {
    await writeFile(exportPath, JSON.stringify(accounts.map(({ email, password }) => ({ email, password })), null, 2),
      { mode: 0o600 });
    console.log('Local synthetic accounts written to ' + exportPath);
  }
  console.log(`Saudi Neon gateway listening on http://127.0.0.1:${port}`);
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => server.close(() => { void postgres?.db.close(); }));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await startGateway();
}
