import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import type { AppEnv } from '../index';
import { fail, uid, sha256Hex, clientIp } from '../lib/util';
import { sendLeadAlert } from '../lib/alert';

const RATE_LIMIT = 5;
const RATE_WINDOW_S = 10 * 60;

const t = (max: number) => z.string().trim().max(max);
const common = {
  name: t(120).min(1, 'Name is required'),
  website2: z.string().max(500).optional(), // honeypot: real visitors never fill it
  source_page: t(300).optional(),
};
const leadSchema = z.discriminatedUnion('form', [
  z.object({
    form: z.literal('audit'),
    ...common,
    brand: t(160).min(1, 'Brand is required'),
    site: t(300).optional(),
    spend: t(60).optional(),
    issue: t(160).optional(),
    note: t(2000).optional(),
  }),
  z.object({
    form: z.literal('waitlist'),
    ...common,
    contact: t(160).min(1, 'Contact is required'),
    track: t(80).optional(),
    role: t(80).optional(),
  }),
]);
export type LeadInput = z.infer<typeof leadSchema>;

const pub = new Hono<AppEnv>();

pub.post(
  '/api/leads',
  zValidator('json', leadSchema, (r, c) => {
    if (!r.success) return fail(c, 400, r.error.issues[0]?.message || 'Invalid form');
  }),
  async (c) => {
    const body = c.req.valid('json');

    // Honeypot: pretend success so bots learn nothing, store nothing.
    if (body.website2) return c.json({ id: uid() });

    const ipHash = await sha256Hex((c.env.IP_SALT || '') + '|' + clientIp(c));
    const now = Math.floor(Date.now() / 1000);
    const windowStart = now - (now % RATE_WINDOW_S);
    const row = await c.env.DB.prepare(
      `INSERT INTO rate_limits (ip_hash, window_start, count) VALUES (?1, ?2, 1)
       ON CONFLICT (ip_hash, window_start) DO UPDATE SET count = count + 1
       RETURNING count`,
    )
      .bind(ipHash, windowStart)
      .first<{ count: number }>();
    if ((row?.count ?? 0) > RATE_LIMIT) return fail(c, 429, 'Too many tries. Please use WhatsApp.');

    const id = uid();
    const b = body as Record<string, string | undefined>;
    await c.env.DB.prepare(
      `INSERT INTO leads (id, form, name, contact, brand, site, spend, issue, note, track, role, source_page, user_agent, ip_hash)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)`,
    )
      .bind(
        id, body.form, body.name,
        b.contact ?? null, b.brand ?? null, b.site ?? null, b.spend ?? null, b.issue ?? null, b.note ?? null,
        b.track ?? null, b.role ?? null,
        b.source_page ?? null, (c.req.header('User-Agent') || '').slice(0, 300), ipHash,
      )
      .run();

    // Old rate-limit windows are cleaned up opportunistically.
    c.executionCtx.waitUntil(
      c.env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?1').bind(windowStart - RATE_WINDOW_S).run(),
    );
    // F11: alert email after the save. Never blocks or fails the visitor's request.
    c.executionCtx.waitUntil(
      sendLeadAlert(c.env, id, b).then((ok) =>
        ok ? c.env.DB.prepare('UPDATE leads SET email_sent = 1 WHERE id = ?1').bind(id).run() : undefined,
      ),
    );
    return c.json({ id });
  },
);

pub.get('/api/reels', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT id, ep, title, description, duration, thumb_url, video_url FROM reels WHERE published = 1 ORDER BY sort, created_at',
  ).all();
  c.header('Cache-Control', 'public, max-age=300');
  return c.json({ reels: results });
});

pub.get('/media/:key{.+}', async (c) => {
  if (!c.env.MEDIA) return fail(c, 404, 'Not found');
  const obj = await c.env.MEDIA.get(c.req.param('key'));
  if (!obj) return fail(c, 404, 'Not found');
  const h = new Headers();
  obj.writeHttpMetadata(h);
  h.set('etag', obj.httpEtag);
  h.set('Cache-Control', 'public, max-age=31536000, immutable');
  return new Response(obj.body, { headers: h });
});

export default pub;
