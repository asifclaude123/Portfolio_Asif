import { z } from 'zod';
import sanitizeHtml from 'sanitize-html';
import { SECTION_DEFS } from './generated';

// One Zod schema per editable section, built from the generated field definitions
// (scripts/mark_content.py reads them off index.html, so a new field is added in one place).

export const SECTION_NAMES: readonly string[] = SECTION_DEFS.map((d) => d.name);
export type SectionName = (typeof SECTION_DEFS)[number]['name'];
export const isSection = (s: string): s is SectionName => SECTION_NAMES.includes(s);
export const HISTORY_KEEP = 20;

export const ICONS = ['i-plane', 'i-check', 'i-arrow', 'i-play', 'i-x', 'i-target', 'i-compass', 'i-funnel', 'i-pen', 'i-loop', 'i-signal', 'i-globe', 'i-menu', 'i-wa'];

export type FieldDef = {
  key: string;
  type: 'text' | 'rich' | 'url' | 'image' | 'icon' | 'list';
  label: string;
  attr?: string;
  required?: boolean;
  item?: readonly FieldDef[];
  template?: string;
};

// Short rich text only: bold, italic, highlight, line break, link.
export function cleanRich(v: string): string {
  return sanitizeHtml(v, {
    allowedTags: ['b', 'strong', 'i', 'em', 'mark', 'br', 'small', 'a', 'span'],
    allowedAttributes: { a: ['href', 'target', 'rel'], span: ['class'] },
    allowedClasses: { span: ['serif', 'g'] },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  })
    .replace(/<br \/>/g, '<br>') // keep the site's own <br> style
    .trim();
}
// Plain text keeps entities (&amp;) but no tags.
const cleanText = (v: string) => sanitizeHtml(v, { allowedTags: [], allowedAttributes: {} }).trim();

const url = z
  .string()
  .trim()
  .max(1000)
  .refine((v) => v === '' || /^(https?:\/\/|mailto:|tel:|\/|#)/.test(v), 'Link must start with https://, mailto:, tel:, / or #');
const image = z
  .string()
  .trim()
  .max(500)
  .refine((v) => /^(\/img\/|\/media\/|https:\/\/)/.test(v), 'Pick an uploaded image');

function fieldSchema(f: FieldDef): z.ZodTypeAny {
  const need = (s: z.ZodString) => (f.required ? s.min(1, `${f.label} is required`) : s);
  switch (f.type) {
    case 'list':
      return z.array(objectSchema(f.item ?? [])).max(60);
    case 'url':
      return f.required ? url.refine((v) => v.length > 0, `${f.label} is required`) : url;
    case 'image':
      return image;
    case 'icon':
      return z.string().refine((v) => ICONS.includes(v.replace(/^#/, '')), 'Unknown icon');
    case 'rich':
      return need(z.string().max(4000)).transform(cleanRich);
    default:
      // element text is stored as escaped HTML; attribute text (alt, placeholder, copy) is raw
      return f.attr ? need(z.string().trim().max(1000)) : need(z.string().max(2000)).transform(cleanText);
  }
}

function objectSchema(fields: readonly FieldDef[]) {
  return z.object(Object.fromEntries(fields.map((f) => [f.key, fieldSchema(f)]))).strict();
}

export const SECTIONS: Record<string, z.ZodTypeAny> = Object.fromEntries(
  (SECTION_DEFS as unknown as { name: string; fields: FieldDef[] }[]).map((d) => [d.name, objectSchema(d.fields)]),
);
