import { env, exports } from 'cloudflare:workers';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

const BASE = 'https://asiforiginals.online';
const ADMIN = 'asifmhofficial.21@gmail.com';

/* ---------- fake Cloudflare Access: our own RSA key, signed JWTs, stubbed certs URL ---------- */
let keys: CryptoKeyPair;
const KID = 'test-kid';
const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === 'string' ? new TextEncoder().encode(b) : new Uint8Array(b);
  let s = '';
  bytes.forEach((x) => (s += String.fromCharCode(x)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
async function jwt(claims: Record<string, unknown>) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64url(JSON.stringify({ alg: 'RS256', kid: KID, typ: 'JWT' }));
  const p = b64url(JSON.stringify({ aud: ['test-aud'], iss: 'https://test.cloudflareaccess.com', exp: now + 600, iat: now, email: ADMIN, ...claims }));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, new TextEncoder().encode(`${h}.${p}`));
  return `${h}.${p}.${b64url(sig)}`;
}

const realFetch = globalThis.fetch;
beforeAll(async () => {
  keys = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const pub = (await crypto.subtle.exportKey('jwk', keys.publicKey)) as JsonWebKey;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url === 'https://test.cloudflareaccess.com/cdn-cgi/access/certs') {
      return Response.json({ keys: [{ ...pub, kid: KID, alg: 'RS256', use: 'sig' }] });
    }
    return realFetch(input as RequestInfo, init);
  });
});
afterAll(() => vi.restoreAllMocks());

const call = (path: string, init: RequestInit = {}) => exports.default.fetch(new Request(BASE + path, init));
let token = '';
const asAdmin = async (path: string, init: RequestInit = {}) => {
  token ||= await jwt({});
  const headers = new Headers(init.headers);
  headers.set('Cf-Access-Jwt-Assertion', token);
  return call(path, { ...init, headers });
};
const json = (body: unknown, method = 'POST'): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const ip = (n: string, init: RequestInit): RequestInit => {
  const headers = new Headers(init.headers);
  headers.set('CF-Connecting-IP', n);
  return { ...init, headers };
};

/* ---------------- public ---------------- */
describe('public API', () => {
  it('GET /api/health', async () => {
    const r = await call('/api/health');
    expect(r.status).toBe(200);
  });

  it('GET /api/reels returns the 6 seeded reels in order', async () => {
    const r = await call('/api/reels');
    expect(r.status).toBe(200);
    const { reels } = (await r.json()) as { reels: { ep: string }[] };
    expect(reels.map((x) => x.ep)).toEqual(['Ep 01', 'Ep 02', 'Ep 03', 'Ep 04', 'Ep 05', 'Ep 06']);
    expect(r.headers.get('Cache-Control')).toContain('max-age=300');
  });

  it('POST /api/leads saves an audit lead', async () => {
    const r = await call('/api/leads', ip('1.1.1.1', json({ form: 'audit', name: 'Rafi', brand: 'Shop BD', site: 'shop.bd', spend: '$1K to $5K', issue: 'Traffic comes, orders don\'t', note: 'hi' })));
    expect(r.status).toBe(200);
    const { id } = (await r.json()) as { id: string };
    const row = await env.DB.prepare('SELECT form, name, brand, status, ip_hash FROM leads WHERE id = ?').bind(id).first<Record<string, string>>();
    expect(row).toMatchObject({ form: 'audit', name: 'Rafi', brand: 'Shop BD', status: 'new' });
    expect(row!.ip_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('POST /api/leads saves a waitlist lead', async () => {
    const r = await call('/api/leads', ip('1.1.1.2', json({ form: 'waitlist', name: 'Nila', contact: '01700000000', track: 'Foundations', role: 'Student' })));
    expect(r.status).toBe(200);
  });

  it('POST /api/leads rejects missing required fields with 400', async () => {
    const r = await call('/api/leads', ip('1.1.1.3', json({ form: 'audit', name: 'X' })));
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ error: { code: 400 } });
    expect((await call('/api/leads', ip('1.1.1.3', json({ form: 'other', name: 'X' })))).status).toBe(400);
  });

  it('honeypot: returns 200 but stores nothing', async () => {
    const before = await env.DB.prepare('SELECT COUNT(*) n FROM leads').first<{ n: number }>();
    const r = await call('/api/leads', ip('1.1.1.4', json({ form: 'waitlist', name: 'Bot', contact: 'x', website2: 'http://spam' })));
    expect(r.status).toBe(200);
    const after = await env.DB.prepare('SELECT COUNT(*) n FROM leads').first<{ n: number }>();
    expect(after!.n).toBe(before!.n);
  });

  it('rate limit: 6th try in 10 minutes from one IP gets 429', async () => {
    const body = json({ form: 'waitlist', name: 'R', contact: 'r@x.com' });
    for (let i = 0; i < 5; i++) expect((await call('/api/leads', ip('9.9.9.9', body))).status).toBe(200);
    const r = await call('/api/leads', ip('9.9.9.9', body));
    expect(r.status).toBe(429);
  });

  it('GET /media/:key serves an R2 object, 404 when missing', async () => {
    await env.MEDIA!.put('t/one.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47]), { httpMetadata: { contentType: 'image/png' } });
    const r = await call('/media/t/one.png');
    expect(r.status).toBe(200);
    expect(r.headers.get('Content-Type')).toBe('image/png');
    await r.arrayBuffer();
    expect((await call('/media/t/none.png')).status).toBe(404);
  });

  it('unknown /api route → JSON 404', async () => {
    const r = await call('/api/nope');
    expect(r.status).toBe(404);
  });
});

/* ---------------- auth ---------------- */
describe('admin auth', () => {
  it('403 without login, 200 with a valid Access JWT', async () => {
    expect((await call('/api/admin/leads')).status).toBe(403);
    expect((await call('/admin')).status).toBe(403);
    const r = await asAdmin('/api/admin/me');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ email: ADMIN });
  });

  it('rejects wrong audience, expired token, other emails and bad signatures', async () => {
    const bad = async (claims: Record<string, unknown>) =>
      (await call('/api/admin/me', { headers: { 'Cf-Access-Jwt-Assertion': await jwt(claims) } })).status;
    expect(await bad({ aud: ['other'] })).toBe(403);
    expect(await bad({ exp: Math.floor(Date.now() / 1000) - 10 })).toBe(403);
    expect(await bad({ email: 'someone@else.com' })).toBe(403);
    const t = await jwt({});
    const tampered = t.slice(0, -4) + (t.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    expect((await call('/api/admin/me', { headers: { 'Cf-Access-Jwt-Assertion': tampered } })).status).toBe(403);
  });
});

/* ---------------- admin: leads ---------------- */
describe('admin leads', () => {
  it('lists, filters, reads, updates and exports CSV', async () => {
    const list = (await (await asAdmin('/api/admin/leads?form=audit')).json()) as { leads: { id: string; form: string }[]; total: number };
    expect(list.total).toBeGreaterThan(0);
    expect(list.leads.every((l) => l.form === 'audit')).toBe(true);
    const id = list.leads[0].id;

    expect((await asAdmin(`/api/admin/leads/${id}`)).status).toBe(200);
    expect((await asAdmin('/api/admin/leads/missing')).status).toBe(404);

    const upd = await asAdmin(`/api/admin/leads/${id}`, json({ status: 'contacted', admin_note: 'called' }, 'PATCH'));
    expect(upd.status).toBe(200);
    expect(await upd.json()).toMatchObject({ lead: { status: 'contacted', admin_note: 'called' } });
    expect((await asAdmin(`/api/admin/leads/${id}`, json({ status: 'maybe' }, 'PATCH'))).status).toBe(400);

    const contacted = (await (await asAdmin('/api/admin/leads?status=contacted')).json()) as { total: number };
    expect(contacted.total).toBe(1);

    const csv = await asAdmin('/api/admin/leads.csv');
    expect(csv.status).toBe(200);
    expect(csv.headers.get('Content-Type')).toContain('text/csv');
    const text = await csv.text();
    expect(text).toContain('"Rafi"');
    expect(text.split('\r\n')[0]).toContain('"form"');
  });
});

/* ---------------- admin: posts ---------------- */
describe('admin posts', () => {
  it('create, slug clash, update, read, delete', async () => {
    const c1 = await asAdmin('/api/admin/posts', json({ title: 'Why ROAS Lies', body_md: '# Hi\n\n<script>x</script>\n\nRead [link](https://example.com)', published: true }));
    expect(c1.status).toBe(201);
    const { post } = (await c1.json()) as { post: { id: string; slug: string; body_html: string; published_at: string } };
    expect(post.slug).toBe('why-roas-lies');
    expect(post.body_html).not.toContain('<script>');
    expect(post.body_html).toContain('target="_blank"');
    expect(post.published_at).toBeTruthy();

    const clash = await asAdmin('/api/admin/posts', json({ title: 'Why ROAS lies', body_md: 'x' }));
    expect(clash.status).toBe(409);

    const up = await asAdmin(`/api/admin/posts/${post.id}`, json({ title: 'Why ROAS Lies', slug: 'roas', body_md: 'new', published: false }, 'PUT'));
    expect(up.status).toBe(200);
    expect(await up.json()).toMatchObject({ post: { slug: 'roas', published: 0 } });

    expect((await asAdmin('/api/admin/posts')).status).toBe(200);
    expect((await asAdmin(`/api/admin/posts/${post.id}`)).status).toBe(200);
    expect((await asAdmin('/api/admin/posts', json({ title: '', body_md: 'x' }))).status).toBe(400);

    const prev = await asAdmin('/api/admin/preview-markdown', json({ body_md: '**b**' }));
    expect(await prev.json()).toEqual({ html: '<p><strong>b</strong></p>\n' });

    expect((await asAdmin(`/api/admin/posts/${post.id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await asAdmin(`/api/admin/posts/${post.id}`, { method: 'DELETE' })).status).toBe(404);
  });
});

/* ---------------- admin: reels ---------------- */
describe('admin reels', () => {
  it('create, update, reorder, delete', async () => {
    const c1 = await asAdmin('/api/admin/reels', json({ ep: 'Ep 07', title: 'New one', thumb_url: '/img/reel-03.webp', video_url: 'https://youtu.be/x' }));
    expect(c1.status).toBe(201);
    const { reel } = (await c1.json()) as { reel: { id: string; sort: number } };
    expect(reel.sort).toBe(7);

    expect((await asAdmin(`/api/admin/reels/${reel.id}`, json({ ep: 'Ep 07', title: 'Renamed', thumb_url: '/img/x.webp', published: false }, 'PUT'))).status).toBe(200);
    expect((await asAdmin('/api/admin/reels', json({ ep: 'Ep 08', title: 'x', thumb_url: '/x', video_url: 'not a url' }))).status).toBe(400);

    const all = (await (await asAdmin('/api/admin/reels')).json()) as { reels: { id: string }[] };
    const ids = all.reels.map((r) => r.id).reverse();
    expect((await asAdmin('/api/admin/reels/order', json({ ids }, 'PUT'))).status).toBe(200);
    const pub = (await (await call('/api/reels')).json()) as { reels: { id: string }[] };
    expect(pub.reels[0].id).toBe('reel-06'); // unpublished new reel is hidden, reversed order applies
    expect(pub.reels.find((r) => r.id === reel.id)).toBeUndefined();

    expect((await asAdmin(`/api/admin/reels/${reel.id}`, { method: 'DELETE' })).status).toBe(200);
  });
});

/* ---------------- admin: site content (F10) ---------------- */
type Hero = Record<string, unknown> & { span_3: string; li_list: { li: string; icon: string }[] };
const getSection = async <T,>(s: string) =>
  ((await (await asAdmin(`/api/admin/content/${s}`)).json()) as { content: { data: T; version: number; updated_by: string } }).content;
const staticHome = async () => (await env.ASSETS.fetch(new Request(BASE + '/'))).text();

describe('admin content', () => {
  it('seeded page renders byte-identical to the static file', async () => {
    const r = await call('/');
    expect(r.status).toBe(200);
    expect(await r.text()).toBe(await staticHome());
  });

  it('save shows on the page, keeps 20 versions, restore works', async () => {
    const seed = await getSection<Hero>('hero');
    expect(seed.version).toBe(1);
    expect(seed.data.span_3).toBe('Strategy first.');
    expect((await asAdmin('/api/admin/content/nope')).status).toBe(404);

    for (let i = 2; i <= 23; i++) {
      const r = await asAdmin('/api/admin/content/hero', json({ data: { ...seed.data, span_3: `Line ${i}` } }, 'PUT'));
      expect(await r.json()).toEqual({ ok: true, version: i });
    }
    const cur = await getSection<Hero>('hero');
    expect(cur).toMatchObject({ version: 23, updated_by: ADMIN });
    expect(await (await call('/')).text()).toContain('<span data-c="hero:span_3">Line 23</span>');

    const h = (await (await asAdmin('/api/admin/content/hero/history')).json()) as { history: { version: number }[] };
    expect(h.history.length).toBe(20);
    expect(h.history[0].version).toBe(23);

    const rs = await asAdmin('/api/admin/content/hero/restore/5', { method: 'POST' });
    expect(await rs.json()).toEqual({ ok: true, version: 24 });
    expect((await getSection<Hero>('hero')).data.span_3).toBe('Line 5');
    expect((await asAdmin('/api/admin/content/hero/restore/1', { method: 'POST' })).status).toBe(404);

    // put the seed back for the other tests
    await asAdmin('/api/admin/content/hero', json({ data: seed.data }, 'PUT'));
    expect(await (await call('/')).text()).toBe(await staticHome());
  });

  it('validates: unknown fields, empty required text, bad links, unsafe HTML', async () => {
    const seed = await getSection<Hero>('hero');
    const put = (data: unknown) => asAdmin('/api/admin/content/hero', json({ data }, 'PUT'));
    expect((await put({ ...seed.data, extra: 'x' })).status).toBe(400);
    expect((await put({ ...seed.data, span_3: '' })).status).toBe(400);
    const svc = await getSection<Record<string, unknown>>('contact');
    const linkKey = Object.keys(svc.data).find((k) => k.endsWith('_link'))!;
    expect((await asAdmin('/api/admin/content/contact', json({ data: { ...svc.data, [linkKey]: 'javascript:alert(1)' } }, 'PUT'))).status).toBe(400);

    expect((await put({ ...seed.data, span: 'Hi <mark>you</mark><script>x()</script><img src=x onerror=y>' })).status).toBe(200);
    expect((await getSection<Hero>('hero')).data.span).toBe('Hi <mark>you</mark>');
    expect((await put({ ...seed.data, span_3: '<b>bold</b> & co' })).status).toBe(200);
    expect((await getSection<Hero>('hero')).data.span_3).toBe('bold &amp; co');
    await put(seed.data);
  });

  it('lists: add, remove and reorder items, icons included', async () => {
    const seed = await getSection<Hero>('hero');
    const list = [{ li: 'New first point', icon: '#i-globe' }, ...seed.data.li_list.slice(1)];
    expect((await asAdmin('/api/admin/content/hero', json({ data: { ...seed.data, li_list: list } }, 'PUT'))).status).toBe(200);
    const page = await (await call('/')).text();
    const trust = page.slice(page.indexOf('data-c-list="hero:li_list"'), page.indexOf('</ul>', page.indexOf('data-c-list="hero:li_list"')));
    expect((trust.match(/<li>/g) || []).length).toBe(3);
    expect(trust).toContain('New first point');
    expect(trust).toContain('#i-globe');
    expect((await asAdmin('/api/admin/content/hero', json({ data: { ...seed.data, li_list: [{ li: 'x', icon: '#i-nope' }] } }, 'PUT'))).status).toBe(400);

    const svc = await getSection<{ svc_list: { chip_list: unknown[] }[] }>('services');
    const fewer = { ...svc.data, svc_list: svc.data.svc_list.slice(0, 5).reverse() };
    expect((await asAdmin('/api/admin/content/services', json({ data: fewer }, 'PUT'))).status).toBe(200);
    const p2 = await (await call('/')).text();
    expect((p2.match(/<article class="svc">/g) || []).length).toBe(5);
    expect(p2.indexOf('Tracking &amp; Attribution') < 0).toBe(true);

    await asAdmin('/api/admin/content/hero', json({ data: seed.data }, 'PUT'));
    await asAdmin('/api/admin/content/services', json({ data: svc.data }, 'PUT'));
    expect(await (await call('/')).text()).toBe(await staticHome());
  });

  it('content-schema lists every section with fields', async () => {
    const r = (await (await asAdmin('/api/admin/content-schema')).json()) as { sections: { name: string; fields: unknown[] }[] };
    expect(r.sections.map((s) => s.name)).toContain('lab-faq');
    expect(r.sections.every((s) => s.fields.length > 0)).toBe(true);
  });
});

/* ---------------- admin: upload ---------------- */
describe('admin upload', () => {
  const up = (bytes: Uint8Array, type = 'image/png') => {
    const fd = new FormData();
    fd.append('file', new File([bytes], 'a.png', { type }));
    return asAdmin('/api/admin/upload', { method: 'POST', body: fd });
  };
  it('stores a real image in R2 and serves it', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const r = await up(png);
    expect(r.status).toBe(201);
    const { url } = (await r.json()) as { url: string };
    expect(url).toMatch(/^\/media\/uploads\/\d{4}-\d{2}\/.+\.png$/);
    const g = await call(url);
    expect(g.status).toBe(200);
    await g.arrayBuffer();
  });
  it('rejects non-images and files over 5 MB', async () => {
    expect((await up(new TextEncoder().encode('hello'), 'image/png')).status).toBe(415);
    const big = new Uint8Array(5 * 1024 * 1024 + 10);
    big.set([0x89, 0x50, 0x4e, 0x47]);
    expect((await up(big)).status).toBe(413);
  });
});

/* ---------------- Insights pages (F5) ---------------- */
describe('insights SSR', () => {
  it('list shows published posts only, post page renders, unknown slug is 404', async () => {
    await asAdmin('/api/admin/posts', json({ title: 'Live Post', excerpt: 'Short note', body_md: 'Hello **world**', published: true }));
    await asAdmin('/api/admin/posts', json({ title: 'Draft Post', body_md: 'draft', published: false }));
    const list = await call('/insights');
    expect(list.status).toBe(200);
    const html = await list.text();
    expect(html).toContain('href="/insights/live-post"');
    expect(html).not.toContain('Draft Post');
    expect(html).toContain('<header class="nav">');
    expect(html).toContain('href="/#reels"');
    expect(html).toContain('<link rel="canonical" href="https://asiforiginals.online/insights">');

    const post = await call('/insights/live-post');
    expect(post.status).toBe(200);
    const ph = await post.text();
    expect(ph).toContain('<strong>world</strong>');
    expect(ph).toContain('<meta name="description" content="Short note">');

    expect((await call('/insights/draft-post')).status).toBe(404);
    expect((await call('/insights/nope')).status).toBe(404);
  });
});

/* ---------------- Lead email alert (F11) ---------------- */
describe('lead alert', () => {
  it('no email binding: lead saved, email_sent stays 0', async () => {
    const r = await call('/api/leads', ip('5.5.5.5', json({ form: 'audit', name: 'Mail', brand: 'B' })));
    const { id } = (await r.json()) as { id: string };
    await new Promise((ok) => setTimeout(ok, 50));
    const row = await env.DB.prepare('SELECT email_sent FROM leads WHERE id = ?').bind(id).first<{ email_sent: number }>();
    expect(row!.email_sent).toBe(0);
  });

  it('sends one message with all fields, and returns false on failure', async () => {
    const { sendLeadAlert } = await import('../src/lib/alert');
    const sent: Record<string, unknown>[] = [];
    const base = { ...env, ALERT_TO: 'info@asiforiginals.online', ALERT_FROM: 'noreply@asiforiginals.online', SITE_URL: 'https://asiforiginals.online' };
    const ok = await sendLeadAlert({ ...base, ALERT_EMAIL: { send: async (m) => { sent.push(m); return {}; } } }, 'id1', { form: 'waitlist', name: 'Nila', contact: '017', track: 'Foundations', role: 'Student' });
    expect(ok).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: 'info@asiforiginals.online', subject: 'New lead: Lab waitlist · Nila' });
    expect(String(sent[0].text)).toContain('Contact: 017');
    const bad = await sendLeadAlert({ ...base, ALERT_EMAIL: { send: async () => { throw new Error('x'); } } }, 'id2', { form: 'audit', name: 'Q' });
    expect(bad).toBe(false);
  });
});
