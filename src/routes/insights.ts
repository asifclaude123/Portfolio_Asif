import { Hono } from 'hono';
import type { AppEnv } from '../index';

// F5 Insights: server-rendered list + post pages. The shell (icon sprite, nav, footer)
// is taken from the live index.html so the design stays identical to the main site.

type Shell = { sprite: string; header: string; footer: string };
let shellCache: { at: number; v: Shell } | null = null;

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function cut(html: string, start: string, end: string): string {
  const a = html.indexOf(start);
  if (a < 0) return '';
  const b = html.indexOf(end, a);
  return b < 0 ? '' : html.slice(a, b + end.length);
}

async function getShell(env: AppEnv['Bindings'], origin: string): Promise<Shell> {
  if (shellCache && Date.now() - shellCache.at < 5 * 60 * 1000) return shellCache.v;
  const res = await env.ASSETS.fetch(new Request(origin + '/index.html'));
  const html = await res.text();
  // Hash links point at the home page from here.
  const fixLinks = (s: string) => s.replace(/href="#/g, 'href="/#');
  const v: Shell = {
    sprite: cut(html, '<svg width="0" height="0"', '</svg>'),
    header: fixLinks(cut(html, '<header class="nav">', '</header>')).replace(
      '<a href="/insights" class="ins">',
      '<a href="/insights" class="ins" aria-current="page">',
    ),
    footer: fixLinks(cut(html, '<footer>', '</footer>')),
  };
  shellCache = { at: Date.now(), v };
  return v;
}

function page(shell: Shell, o: { title: string; description: string; path: string; image?: string | null; body: string; site: string }) {
  const url = o.site + o.path;
  const img = o.image ? (o.image.startsWith('http') ? o.image : o.site + o.image) : null;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(o.title)}</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="canonical" href="${esc(url)}">
<meta name="description" content="${esc(o.description)}">
<meta property="og:site_name" content="asif originals">
<meta property="og:title" content="${esc(o.title)}">
<meta property="og:description" content="${esc(o.description)}">
<meta property="og:url" content="${esc(url)}">
${img ? `<meta property="og:image" content="${esc(img)}">` : ''}
<meta name="theme-color" content="#F2F0E5">
<link rel="stylesheet" href="/css/fonts.css">
<link rel="stylesheet" href="/css/site.css">
</head>
<body class="ins-page">
${shell.sprite}
${shell.header}
<main id="top">
${o.body}
</main>
${shell.footer}
<script src="/js/insights.js" defer></script>
</body>
</html>`;
}

const fmtDate = (d: string | null) => {
  if (!d) return '';
  const dt = new Date(d.replace(' ', 'T') + 'Z');
  return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' });
};

const ins = new Hono<AppEnv>();

ins.get('/insights', async (c) => {
  const site = c.env.SITE_URL;
  const shell = await getShell(c.env, new URL(c.req.url).origin);
  const { results } = await c.env.DB.prepare(
    'SELECT slug, title, excerpt, cover_url, published_at FROM posts WHERE published = 1 ORDER BY published_at DESC',
  ).all<{ slug: string; title: string; excerpt: string | null; cover_url: string | null; published_at: string | null }>();

  const cards = results.length
    ? `<div class="ins-grid">${results
        .map(
          (p) => `<a class="ins-card" href="/insights/${esc(p.slug)}">
  ${p.cover_url ? `<img src="${esc(p.cover_url)}" alt="" loading="lazy">` : ''}
  <span class="ins-meta">${esc(fmtDate(p.published_at))}</span>
  <h3>${esc(p.title)}</h3>
  ${p.excerpt ? `<p>${esc(p.excerpt)}</p>` : ''}
  <span class="ins-more">Read <svg><use href="#i-arrow"/></svg></span>
</a>`,
        )
        .join('\n')}</div>`
    : `<p class="lede ins-empty">New insights are on the way. Meanwhile, watch the <a href="/#reels">short reels</a>.</p>`;

  const body = `<section class="band ins-head"><div class="wrap">
  <div class="head"><div class="t"><p class="eyebrow">Insights</p><h1 class="display">Notes on growth.<br><span class="serif">Written plainly.</span></h1></div>
  <p class="lede">Breakdowns on ads, scaling, retention and owned channels for D2C and eCommerce brands.</p></div>
  ${cards}
</div></section>`;
  c.header('Cache-Control', 'public, max-age=60');
  return c.html(page(shell, { title: 'Insights · asif originals', description: 'Breakdowns on ads, scaling, retention and owned channels for D2C and eCommerce brands.', path: '/insights', body, site }));
});

ins.get('/insights/:slug', async (c) => {
  const site = c.env.SITE_URL;
  const shell = await getShell(c.env, new URL(c.req.url).origin);
  const p = await c.env.DB.prepare(
    'SELECT slug, title, excerpt, cover_url, body_html, published_at FROM posts WHERE slug = ?1 AND published = 1',
  )
    .bind(c.req.param('slug'))
    .first<{ slug: string; title: string; excerpt: string | null; cover_url: string | null; body_html: string; published_at: string | null }>();

  if (!p) {
    const body = `<section class="band ins-head"><div class="wrap ins-404">
  <p class="eyebrow">404</p><h1 class="display">This page is not here.</h1>
  <p class="lede">The link may be old, or the post was taken down.</p>
  <div class="ctas"><a class="btn btn-dark" href="/insights">All insights</a><a class="btn btn-line" href="/">Home</a></div>
</div></section>`;
    return c.html(page(shell, { title: 'Not found · asif originals', description: 'Page not found.', path: c.req.path, body, site }), 404);
  }

  const wa = 'https://wa.me/8801642240401?text=' + encodeURIComponent(`Hi Mahmud, I read "${p.title}" and want to talk about my brand.`);
  const body = `<article class="band ins-post"><div class="wrap">
  <a class="ins-back" href="/insights"><svg><use href="#i-arrow"/></svg>All insights</a>
  <header><p class="eyebrow">${esc(fmtDate(p.published_at))}</p><h1 class="display">${esc(p.title)}</h1>${p.excerpt ? `<p class="lede">${esc(p.excerpt)}</p>` : ''}</header>
  ${p.cover_url ? `<img class="ins-cover" src="${esc(p.cover_url)}" alt="">` : ''}
  <div class="ins-body">${p.body_html}</div>
  <div class="ins-cta"><p>Sounds like your brand?</p><div class="ctas"><a class="btn btn-wa" href="${esc(wa)}" target="_blank" rel="noopener"><svg><use href="#i-wa"/></svg>Talk on WhatsApp</a><a class="btn btn-line" href="/#contact">Book a growth audit</a></div></div>
</div></article>`;
  c.header('Cache-Control', 'public, max-age=60');
  return c.html(page(shell, { title: `${p.title} · asif originals`, description: p.excerpt || p.title, path: `/insights/${p.slug}`, image: p.cover_url, body, site }));
});

export default ins;
