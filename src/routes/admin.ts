import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import type { AppEnv } from '../index';
import { fail, uid, slugify, csvCell } from '../lib/util';
import { renderMarkdown } from '../lib/markdown';
import { SECTIONS, isSection, HISTORY_KEEP, ICONS } from '../content/sections';
import { SECTION_DEFS } from '../content/generated';
import { forgetContent } from '../lib/render';

const admin = new Hono<AppEnv>();

const bad = (r: { success: boolean; error?: z.ZodError }, c: Parameters<typeof fail>[0]) => {
  if (!r.success) return fail(c, 400, r.error?.issues[0]?.message || 'Invalid input');
};

admin.get('/me', (c) => c.json({ email: c.get('user').email }));

/* ---------------- Leads ---------------- */
const FORMS = ['audit', 'waitlist'] as const;
const STATUSES = ['new', 'contacted', 'won', 'lost'] as const;
const leadFilter = z.object({
  form: z.enum(FORMS).optional(),
  status: z.enum(STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});

function leadWhere(q: { form?: string; status?: string }) {
  const where: string[] = [];
  const args: string[] = [];
  if (q.form) { args.push(q.form); where.push(`form = ?${args.length}`); }
  if (q.status) { args.push(q.status); where.push(`status = ?${args.length}`); }
  return { sql: where.length ? ' WHERE ' + where.join(' AND ') : '', args };
}

const LEAD_COLS = 'id, form, name, contact, brand, site, spend, issue, note, track, role, status, admin_note, source_page, email_sent, created_at, updated_at';

admin.get('/leads', zValidator('query', leadFilter, bad), async (c) => {
  const q = c.req.valid('query');
  const w = leadWhere(q);
  const n = w.args.length;
  const { results } = await c.env.DB.prepare(
    `SELECT ${LEAD_COLS} FROM leads${w.sql} ORDER BY created_at DESC LIMIT ?${n + 1} OFFSET ?${n + 2}`,
  ).bind(...w.args, q.limit, q.offset).all();
  const total = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM leads${w.sql}`).bind(...w.args).first<{ n: number }>();
  return c.json({ leads: results, total: total?.n ?? 0 });
});

admin.get('/leads.csv', zValidator('query', leadFilter.pick({ form: true, status: true }), bad), async (c) => {
  const w = leadWhere(c.req.valid('query'));
  const { results } = await c.env.DB.prepare(`SELECT ${LEAD_COLS} FROM leads${w.sql} ORDER BY created_at DESC`).bind(...w.args).all();
  const cols = LEAD_COLS.split(', ');
  const lines = [cols.map(csvCell).join(','), ...results.map((r) => cols.map((k) => csvCell((r as Record<string, unknown>)[k])).join(','))];
  c.header('Content-Type', 'text/csv; charset=utf-8');
  c.header('Content-Disposition', `attachment; filename="leads-${new Date().toISOString().slice(0, 10)}.csv"`);
  return c.body('﻿' + lines.join('\r\n'));
});

admin.get('/leads/:id', async (c) => {
  const r = await c.env.DB.prepare(`SELECT ${LEAD_COLS} FROM leads WHERE id = ?1`).bind(c.req.param('id')).first();
  return r ? c.json({ lead: r }) : fail(c, 404, 'Lead not found');
});

admin.patch(
  '/leads/:id',
  zValidator('json', z.object({ status: z.enum(STATUSES).optional(), admin_note: z.string().max(4000).nullable().optional() }).refine((v) => v.status !== undefined || v.admin_note !== undefined, 'Nothing to update'), bad),
  async (c) => {
    const b = c.req.valid('json');
    const r = await c.env.DB.prepare(
      `UPDATE leads SET status = COALESCE(?2, status), admin_note = CASE WHEN ?3 THEN ?4 ELSE admin_note END, updated_at = datetime('now')
       WHERE id = ?1 RETURNING ${LEAD_COLS}`,
    ).bind(c.req.param('id'), b.status ?? null, b.admin_note !== undefined ? 1 : 0, b.admin_note ?? null).first();
    return r ? c.json({ lead: r }) : fail(c, 404, 'Lead not found');
  },
);

/* ---------------- Posts (Insights) ---------------- */
const postBody = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  slug: z.string().trim().max(80).optional(),
  excerpt: z.string().trim().max(400).nullable().optional(),
  cover_url: z.string().trim().max(500).nullable().optional(),
  body_md: z.string().min(1, 'Body is required').max(200_000),
  published: z.boolean().default(false),
});

const POST_LIST_COLS = 'id, slug, title, excerpt, cover_url, published, published_at, created_at, updated_at';

admin.get('/posts', async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT ${POST_LIST_COLS} FROM posts ORDER BY created_at DESC`).all();
  return c.json({ posts: results });
});

admin.get('/posts/:id', async (c) => {
  const r = await c.env.DB.prepare('SELECT * FROM posts WHERE id = ?1').bind(c.req.param('id')).first();
  return r ? c.json({ post: r }) : fail(c, 404, 'Post not found');
});

async function savePost(c: Context<AppEnv>, id: string | null, b: z.infer<typeof postBody>) {
  const slug = slugify(b.slug || b.title);
  if (!slug) return fail(c, 400, 'Slug is empty');
  const clash = await c.env.DB.prepare('SELECT id FROM posts WHERE slug = ?1 AND id != ?2').bind(slug, id ?? '').first();
  if (clash) return fail(c, 409, 'Slug already used');
  const html = renderMarkdown(b.body_md);
  if (id) {
    const r = await c.env.DB.prepare(
      `UPDATE posts SET slug=?2, title=?3, excerpt=?4, cover_url=?5, body_md=?6, body_html=?7, published=?8,
         published_at = CASE WHEN ?8 = 1 THEN COALESCE(published_at, datetime('now')) ELSE published_at END,
         updated_at = datetime('now') WHERE id = ?1 RETURNING *`,
    ).bind(id, slug, b.title, b.excerpt ?? null, b.cover_url ?? null, b.body_md, html, b.published ? 1 : 0).first();
    return r ? c.json({ post: r }) : fail(c, 404, 'Post not found');
  }
  const r = await c.env.DB.prepare(
    `INSERT INTO posts (id, slug, title, excerpt, cover_url, body_md, body_html, published, published_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, CASE WHEN ?8 = 1 THEN datetime('now') END) RETURNING *`,
  ).bind(uid(), slug, b.title, b.excerpt ?? null, b.cover_url ?? null, b.body_md, html, b.published ? 1 : 0).first();
  return c.json({ post: r }, 201);
}

admin.post('/posts', zValidator('json', postBody, bad), (c) => savePost(c, null, c.req.valid('json')));
admin.put('/posts/:id', zValidator('json', postBody, bad), (c) => savePost(c, c.req.param('id'), c.req.valid('json')));
admin.delete('/posts/:id', async (c) => {
  const r = await c.env.DB.prepare('DELETE FROM posts WHERE id = ?1').bind(c.req.param('id')).run();
  return r.meta.changes ? c.json({ ok: true }) : fail(c, 404, 'Post not found');
});
admin.post('/preview-markdown', zValidator('json', z.object({ body_md: z.string().max(200_000) }), bad), (c) =>
  c.json({ html: renderMarkdown(c.req.valid('json').body_md) }),
);

/* ---------------- Reels ---------------- */
const reelBody = z.object({
  ep: z.string().trim().min(1, 'Episode is required').max(20),
  title: z.string().trim().min(1, 'Title is required').max(120),
  description: z.string().trim().max(400).nullable().optional(),
  duration: z.string().trim().max(10).nullable().optional(),
  thumb_url: z.string().trim().min(1, 'Thumbnail is required').max(500),
  video_url: z.string().trim().url('Video link must be a full URL').max(500).nullable().optional().or(z.literal('')),
  published: z.boolean().default(true),
});

admin.get('/reels', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM reels ORDER BY sort, created_at').all();
  return c.json({ reels: results });
});

admin.post('/reels', zValidator('json', reelBody, bad), async (c) => {
  const b = c.req.valid('json');
  const max = await c.env.DB.prepare('SELECT COALESCE(MAX(sort), 0) AS m FROM reels').first<{ m: number }>();
  const r = await c.env.DB.prepare(
    `INSERT INTO reels (id, ep, title, description, duration, thumb_url, video_url, sort, published)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9) RETURNING *`,
  ).bind(uid(), b.ep, b.title, b.description ?? null, b.duration ?? null, b.thumb_url, b.video_url || null, (max?.m ?? 0) + 1, b.published ? 1 : 0).first();
  return c.json({ reel: r }, 201);
});

// Must be registered before /reels/:id
admin.put('/reels/order', zValidator('json', z.object({ ids: z.array(z.string().min(1)).min(1).max(200) }), bad), async (c) => {
  const { ids } = c.req.valid('json');
  await c.env.DB.batch(ids.map((id, i) => c.env.DB.prepare("UPDATE reels SET sort = ?2, updated_at = datetime('now') WHERE id = ?1").bind(id, i + 1)));
  return c.json({ ok: true });
});

admin.put('/reels/:id', zValidator('json', reelBody, bad), async (c) => {
  const b = c.req.valid('json');
  const r = await c.env.DB.prepare(
    `UPDATE reels SET ep=?2, title=?3, description=?4, duration=?5, thumb_url=?6, video_url=?7, published=?8, updated_at=datetime('now')
     WHERE id = ?1 RETURNING *`,
  ).bind(c.req.param('id'), b.ep, b.title, b.description ?? null, b.duration ?? null, b.thumb_url, b.video_url || null, b.published ? 1 : 0).first();
  return r ? c.json({ reel: r }) : fail(c, 404, 'Reel not found');
});

admin.delete('/reels/:id', async (c) => {
  const r = await c.env.DB.prepare('DELETE FROM reels WHERE id = ?1').bind(c.req.param('id')).run();
  return r.meta.changes ? c.json({ ok: true }) : fail(c, 404, 'Reel not found');
});

/* ---------------- Site content (F10) ---------------- */
// Field definitions drive the admin form (Phase 5).
admin.get('/content-schema', (c) => c.json({ sections: SECTION_DEFS, icons: ICONS }));

admin.get('/content/:section', async (c) => {
  const s = c.req.param('section');
  if (!isSection(s)) return fail(c, 404, 'Unknown section');
  const r = await c.env.DB.prepare('SELECT section, data, version, updated_at, updated_by FROM site_content WHERE section = ?1').bind(s).first<{ data: string }>();
  return c.json({ section: s, content: r ? { ...r, data: JSON.parse(r.data) } : null });
});

async function writeSection(env: AppEnv['Bindings'], section: string, data: unknown, by: string) {
  const json = JSON.stringify(data);
  const cur = await env.DB.prepare('SELECT version FROM site_content WHERE section = ?1').bind(section).first<{ version: number }>();
  const version = (cur?.version ?? 0) + 1;
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO site_content (section, data, version, updated_at, updated_by) VALUES (?1, ?2, ?3, datetime('now'), ?4)
       ON CONFLICT (section) DO UPDATE SET data = excluded.data, version = excluded.version, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    ).bind(section, json, version, by),
    env.DB.prepare('INSERT INTO site_content_history (section, version, data, saved_by) VALUES (?1, ?2, ?3, ?4)').bind(section, version, json, by),
    env.DB.prepare(
      `DELETE FROM site_content_history WHERE section = ?1 AND id NOT IN
         (SELECT id FROM site_content_history WHERE section = ?1 ORDER BY version DESC LIMIT ?2)`,
    ).bind(section, HISTORY_KEEP),
  ]);
  forgetContent();
  return version;
}

admin.put('/content/:section', async (c) => {
  const s = c.req.param('section');
  if (!isSection(s)) return fail(c, 404, 'Unknown section');
  let body: unknown;
  try { body = await c.req.json(); } catch { return fail(c, 400, 'Body must be JSON'); }
  const parsed = SECTIONS[s].safeParse((body as { data?: unknown })?.data);
  if (!parsed.success) return fail(c, 400, parsed.error.issues[0]?.message || 'Invalid content');
  const version = await writeSection(c.env, s, parsed.data, c.get('user').email);
  return c.json({ ok: true, version });
});

admin.get('/content/:section/history', async (c) => {
  const s = c.req.param('section');
  if (!isSection(s)) return fail(c, 404, 'Unknown section');
  const { results } = await c.env.DB.prepare(
    'SELECT version, saved_at, saved_by FROM site_content_history WHERE section = ?1 ORDER BY version DESC',
  ).bind(s).all();
  return c.json({ history: results });
});

admin.post('/content/:section/restore/:version', async (c) => {
  const s = c.req.param('section');
  if (!isSection(s)) return fail(c, 404, 'Unknown section');
  const v = Number(c.req.param('version'));
  if (!Number.isInteger(v) || v < 1) return fail(c, 400, 'Bad version');
  const old = await c.env.DB.prepare('SELECT data FROM site_content_history WHERE section = ?1 AND version = ?2').bind(s, v).first<{ data: string }>();
  if (!old) return fail(c, 404, 'Version not found');
  // Restoring saves the old data as a new version, so the restore itself can be undone.
  const version = await writeSection(c.env, s, JSON.parse(old.data), c.get('user').email);
  return c.json({ ok: true, version });
});

/* ---------------- Upload ---------------- */
const MAX_UPLOAD = 5 * 1024 * 1024;
const TYPES: Record<string, string> = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };

function sniff(b: Uint8Array): string | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

admin.post('/upload', async (c) => {
  if (!c.env.MEDIA) return fail(c, 503, 'Image storage is not set up yet');
  const len = Number(c.req.header('Content-Length') || 0);
  if (len > MAX_UPLOAD + 64 * 1024) return fail(c, 413, 'Image must be 5 MB or less');
  let form: FormData;
  try { form = await c.req.formData(); } catch { return fail(c, 400, 'Send the image as form data'); }
  const file = form.get('file');
  if (!(file instanceof File)) return fail(c, 400, 'No file');
  if (file.size > MAX_UPLOAD) return fail(c, 413, 'Image must be 5 MB or less');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniff(bytes);
  if (!type) return fail(c, 415, 'Only WebP, JPG or PNG');
  const key = `uploads/${new Date().toISOString().slice(0, 7)}/${uid()}.${TYPES[type]}`;
  await c.env.MEDIA.put(key, bytes, { httpMetadata: { contentType: type } });
  return c.json({ url: `/media/${key}` }, 201);
});

export default admin;
