import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';

/** Markdown → sanitized HTML (stored in posts.body_html). */
export function renderMarkdown(md: string): string {
  const raw = marked.parse(md, { async: false, gfm: true, breaks: false }) as string;
  return sanitizeHtml(raw, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img', 'h1', 'h2', 'figure', 'figcaption']),
    allowedAttributes: {
      a: ['href', 'title', 'target', 'rel'],
      img: ['src', 'alt', 'title', 'width', 'height', 'loading'],
      '*': ['id'],
    },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    transformTags: {
      a: (tag, attribs) => {
        const ext = /^https?:\/\//.test(attribs.href || '') && !(attribs.href || '').includes('asiforiginals.online');
        return { tagName: 'a', attribs: ext ? { ...attribs, target: '_blank', rel: 'noopener' } : attribs };
      },
      img: (tag, attribs) => ({ tagName: 'img', attribs: { ...attribs, loading: 'lazy' } }),
    },
  });
}
