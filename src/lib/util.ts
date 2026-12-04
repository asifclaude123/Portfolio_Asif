import type { Context } from 'hono';

export type ErrCode = 400 | 401 | 403 | 404 | 409 | 413 | 415 | 429 | 500 | 503;

/** Spec error shape: {error:{code,message}} */
export const fail = (c: Context, code: ErrCode, message: string) => c.json({ error: { code, message } }, code);

export const uid = () => crypto.randomUUID();

export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const clientIp = (c: Context) =>
  c.req.header('CF-Connecting-IP') || c.req.header('X-Forwarded-For')?.split(',')[0]?.trim() || '0.0.0.0';

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/** CSV cell: quote everything, double inner quotes, neutralise spreadsheet formulas. */
export function csvCell(v: unknown): string {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
