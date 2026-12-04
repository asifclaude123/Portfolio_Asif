// Cloudflare Access JWT check (TRD: Worker verifies Cf-Access-Jwt-Assertion, team domain + AUD).
// Docs: https://developers.cloudflare.com/cloudflare-one/identity/authorization-cookie/validating-json/
import type { MiddlewareHandler } from 'hono';
import type { Env } from '../index';

type Jwk = JsonWebKey & { kid: string };
let certCache: { at: number; keys: Jwk[] } | null = null;

function b64urlToBytes(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(b, (ch) => ch.charCodeAt(0));
}
const decodeJson = (s: string) => JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));

async function getKeys(teamDomain: string, force = false): Promise<Jwk[]> {
  if (!force && certCache && Date.now() - certCache.at < 60 * 60 * 1000) return certCache.keys;
  const res = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error('certs fetch failed');
  const { keys } = (await res.json()) as { keys: Jwk[] };
  certCache = { at: Date.now(), keys };
  return keys;
}

export type AccessUser = { email: string };

export async function verifyAccessJwt(token: string, env: Env): Promise<AccessUser | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, p, sig] = parts;
  const header = decodeJson(h);
  const payload = decodeJson(p);
  if (header.alg !== 'RS256') return null;

  let keys = await getKeys(env.ACCESS_TEAM_DOMAIN);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    keys = await getKeys(env.ACCESS_TEAM_DOMAIN, true);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) return null;

  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(sig), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) return null;

  const now = Math.floor(Date.now() / 1000);
  const aud: string[] = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(env.ACCESS_AUD)) return null;
  if (payload.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) return null;
  if (typeof payload.exp !== 'number' || payload.exp < now) return null;
  if (typeof payload.nbf === 'number' && payload.nbf > now + 60) return null;

  const email = String(payload.email || '').toLowerCase();
  const allowed = (env.ADMIN_EMAILS || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
  if (!email || !allowed.includes(email)) return null;
  return { email };
}

/** Blocks the request unless a valid Access JWT for an allowed email is present. */
export const requireAccess: MiddlewareHandler<{ Bindings: Env; Variables: { user: AccessUser } }> = async (c, next) => {
  const isApi = c.req.path.startsWith('/api/');
  const deny = (status: 401 | 403, message: string) =>
    isApi ? c.json({ error: { code: status, message } }, status) : c.text(message, status);

  if (!c.env.ACCESS_TEAM_DOMAIN || !c.env.ACCESS_AUD) return deny(403, 'Admin login is not set up yet');
  const token = c.req.header('Cf-Access-Jwt-Assertion');
  if (!token) return deny(403, 'Login required');
  let user: AccessUser | null = null;
  try {
    user = await verifyAccessJwt(token, c.env);
  } catch {
    user = null;
  }
  if (!user) return deny(403, 'Session expired, reload to log in again');
  c.set('user', user);
  await next();
};
