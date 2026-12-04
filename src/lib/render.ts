// F10: fill the marked index.html from site_content with HTMLRewriter.
// Markers (added by scripts/mark_content.py):
//   data-c="sec:key"            inner HTML
//   data-c-a="attr=sec:key|..." attribute values
//   data-c-list="sec:key"       repeatable list, rendered from LIST_TEMPLATES
// Inside list items the refs are relative ("key"). If D1 fails, the static file is served as is.
import type { Env } from '../index';
import { LIST_TEMPLATES } from '../content/generated';

export type SiteData = Record<string, Record<string, unknown>>;

let memo: { at: number; data: SiteData } | null = null;
const TTL_MS = 15_000; // "Live in under a minute": each isolate re-reads at most every 15 s

export function forgetContent() {
  memo = null;
}

export async function loadContent(env: Env): Promise<SiteData | null> {
  if (memo && Date.now() - memo.at < TTL_MS) return memo.data;
  try {
    const { results } = await env.DB.prepare('SELECT section, data FROM site_content').all<{ section: string; data: string }>();
    const data: SiteData = {};
    for (const r of results) data[r.section] = JSON.parse(r.data);
    memo = { at: Date.now(), data };
    return data;
  } catch (e) {
    console.error('site_content load failed, serving static page', e);
    return null;
  }
}

const decAttr = (v: string) =>
  v.replace(/&(amp|quot|lt|gt|#39|#x27);/g, (_, e) => ({ amp: '&', quot: '"', lt: '<', gt: '>', '#39': "'", '#x27': "'" })[e as string]!);
const escAttr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

type Scope = { get(ref: string): unknown; path: string };

function pageScope(data: SiteData): Scope {
  return {
    path: '',
    get(ref) {
      const i = ref.indexOf(':');
      if (i < 0) return undefined; // relative ref inside a list item: handled by the list
      return data[ref.slice(0, i)]?.[ref.slice(i + 1)];
    },
  };
}

function itemScope(item: Record<string, unknown>, path: string): Scope {
  return { path, get: (ref) => (ref.includes(':') ? undefined : item[ref]) };
}

function templateKey(scope: Scope, ref: string) {
  return scope.path ? `${scope.path}>${ref}` : ref;
}

function rewriter(scope: Scope) {
  return new HTMLRewriter()
    .on('[data-c]', {
      element(el) {
        const v = scope.get(el.getAttribute('data-c') || '');
        if (typeof v === 'string') el.setInnerContent(v, { html: true });
      },
    })
    .on('[data-c-a]', {
      element(el) {
        for (const pair of (el.getAttribute('data-c-a') || '').split('|')) {
          const eq = pair.indexOf('=');
          if (eq < 0) continue;
          const v = scope.get(pair.slice(eq + 1));
          const name = pair.slice(0, eq);
          if (typeof v !== 'string') continue;
          // HTMLRewriter attribute values are raw source text: encode, and only touch changed
          // values so an unedited page stays byte-identical.
          const enc = escAttr(v);
          if (decAttr(el.getAttribute(name) ?? '') !== v) el.setAttribute(name, enc);
        }
      },
    })
    .on('[data-c-list]', {
      async element(el) {
        const ref = el.getAttribute('data-c-list') || '';
        const items = scope.get(ref);
        if (!Array.isArray(items)) return;
        const key = templateKey(scope, ref);
        const tpl = LIST_TEMPLATES[key];
        if (!tpl) return;
        const parts = await Promise.all(
          items.map(async (it, i) => {
            let h = await renderFragment(tpl.item, itemScope((it ?? {}) as Record<string, unknown>, key));
            if (i === 0 && tpl.firstOpen) h = h.replace(/^(<details\b[^>]*?)>/, '$1 open>');
            return h;
          }),
        );
        el.setInnerContent(tpl.pre + parts.join(tpl.sep) + tpl.suf, { html: true });
      },
    });
}

async function renderFragment(html: string, scope: Scope): Promise<string> {
  // setAttribute re-serialises self-closing tags as `" />`; the source uses `"/>`.
  return (await rewriter(scope).transform(new Response(html)).text()).replace(/" \/>/g, '"/>');
}

/** Render the home page (static index.html) with current content. */
export async function renderPage(env: Env, staticRes: Response): Promise<Response> {
  const data = await loadContent(env);
  if (!data || !Object.keys(data).length) return staticRes;
  const headers = new Headers(staticRes.headers);
  headers.delete('content-length');
  headers.delete('etag');
  headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
  const out = rewriter(pageScope(data)).transform(new Response(staticRes.body, { status: staticRes.status, headers }));
  return out;
}

export { renderFragment as _renderFragmentForTests };
