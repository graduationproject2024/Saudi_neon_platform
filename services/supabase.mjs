import { HttpError } from './http-contract.mjs';

export function supabaseProvider({ url, publishableKey }) {
  if (!url || !publishableKey) throw new Error('Supabase URL and publishable key are required');
  const base = new URL(url);
  if (base.protocol !== 'https:' || base.username || base.password) {
    throw new Error('Supabase requires a configured HTTPS origin');
  }
  // Accept only publishable/legacy anon keys. Neither the gateway nor either
  // application needs a database service-role credential.
  const legacyRole = (() => {
    try {
      return JSON.parse(Buffer.from(publishableKey.split('.')[1], 'base64url').toString()).role;
    } catch { return null; }
  })();
  if (!publishableKey.startsWith('sb_publishable_') && legacyRole !== 'anon') {
    throw new Error('Use a Supabase publishable or legacy anon key');
  }

  async function request(path, body, accessToken) {
    const headers = { apikey: publishableKey, 'content-type': 'application/json' };
    if (accessToken) headers.authorization = `Bearer ${accessToken}`;
    return fetch(new URL(path, base), {
      method: 'POST', headers, body: JSON.stringify(body),
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(7000),
    });
  }

  return {
    async signIn({ email, password }) {
      const response = await request('/auth/v1/token?grant_type=password', { email, password });
      if (!response.ok) {
        if (response.status === 429) throw new HttpError(429, 'rate_limited');
        if (response.status >= 500) throw new HttpError(503, 'unavailable');
        throw new HttpError(401, 'login_failed');
      }
      const session = await response.json();
      return { accessToken: session.access_token, expiresIn: session.expires_in };
    },
    async rpc(identity, name, body) {
      const response = await request(`/rest/v1/rpc/${name}`, body, identity.accessToken);
      if (response.status === 401) throw new HttpError(401, 'session_required');
      if (!response.ok) {
        const error = await response.json();
        throw Object.assign(new Error(error.message), { code: error.code });
      }
      return response.json();
    },
  };
}
