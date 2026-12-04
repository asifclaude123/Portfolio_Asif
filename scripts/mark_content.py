#!/usr/bin/env python3
"""F10 content marking.

Reads public/index.html, finds every editable text, link, image and icon, and
writes back the same file with marker attributes only (no visual change):

  data-c="section:key"           element whose inner HTML is the value
  data-c-a="attr=section:key|.." attributes that are values (href, src, alt, ...)
  data-c-list="section:key"      container whose items repeat (rendered from a template)
  <ao-t data-c=...>text</ao-t>    wrapper (custom tag: no site CSS matches it) added around a bare text run that sits next to an
                                 icon/input, so it can be edited on its own

Inside a list item the keys are relative ("title" instead of "services:title").

Also writes:
  src/content/generated.ts        section + field definitions and list templates
  migrations/0003_seed_content.sql  current values, so day one looks identical

Re-runnable: old markers are stripped first.
"""
import html, json, re, sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'public/index.html'

VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'}
RICH = {'b', 'strong', 'i', 'em', 'mark', 'br', 'small', 'u', 's', 'sup', 'sub', 'code'}
SKIP_TAGS = {'script', 'style', 'svg', 'template', 'textarea', 'pre', 'output', 'table', 'noscript'}
# Elements the page script fills or controls; their content is not editable.
SKIP_IDS = {'quiz', 'planChart', 'p-step-o', 'p-days-o', 'p-rows', 'k-steps', 'k-days', 'k-orders', 'toast',
            'viewer', 'railTrack', 'auditResult', 'labResult', 'wkLb', 'p-warn'}
ATTRS = ['href', 'src', 'alt', 'placeholder', 'value', 'data-copy', 'aria-label']


# ---------------------------------------------------------------- strip old markers
def strip_markers(s: str) -> str:
    s = re.sub(r' data-c-list="[^"]*"', '', s)
    s = re.sub(r' data-c-a="[^"]*"', '', s)
    # unwrap added wrappers
    s = re.sub(r'<span data-cw data-c="[^"]*">(.*?)</span>', r'\1', s, flags=re.S)
    s = re.sub(r'<ao-t data-c="[^"]*">(.*?)</ao-t>', r'\1', s, flags=re.S)
    s = re.sub(r' data-c="[^"]*"', '', s)
    return s


# ---------------------------------------------------------------- tree with source offsets
class Node:
    def __init__(self, tag, attrs, start, open_end, parent):
        self.tag, self.attrs, self.start, self.open_end, self.parent = tag, dict(attrs), start, open_end, parent
        self.children = []   # Node or ('text', start, end)
        self.close_start = self.end = open_end

    def cls(self):
        return (self.attrs.get('class') or '').split()


class Tree(HTMLParser):
    def __init__(self, src):
        super().__init__(convert_charrefs=False)
        self.src = src
        self.lines = [0]
        for m in re.finditer('\n', src):
            self.lines.append(m.end())
        self.root = Node('#root', [], 0, 0, None)
        self.cur = self.root

    def off(self):
        l, c = self.getpos()
        return self.lines[l - 1] + c

    def handle_starttag(self, tag, attrs):
        start = self.off()
        raw = self.get_starttag_text()
        n = Node(tag, attrs, start, start + len(raw), self.cur)
        self.cur.children.append(n)
        if tag not in VOID:
            self.cur = n

    def handle_startendtag(self, tag, attrs):
        start = self.off()
        raw = self.get_starttag_text()
        n = Node(tag, attrs, start, start + len(raw), self.cur)
        n.selfclosing = True
        self.cur.children.append(n)

    def handle_endtag(self, tag):
        start = self.off()
        n = self.cur
        while n is not self.root and n.tag != tag:
            n = n.parent
        if n is self.root:
            return
        # close any unclosed descendants at this point
        c = self.cur
        while c is not n:
            c.close_start = c.end = start
            c = c.parent
        n.close_start = start
        n.end = self.src.index('>', start) + 1
        self.cur = n.parent

    def _text(self, length_from_raw=None):
        start = self.off()
        return start

    def handle_data(self, data):
        start = self.off()
        self.cur.children.append(('text', start, start + len(data)))

    def handle_entityref(self, name):
        start = self.off()
        self.cur.children.append(('text', start, start + len(name) + 2))

    def handle_charref(self, name):
        start = self.off()
        end = self.src.index(';', start) + 1
        self.cur.children.append(('text', start, end))


# ---------------------------------------------------------------- helpers
def is_text(ch):
    return isinstance(ch, tuple)


def text_of(src, ch):
    return src[ch[1]:ch[2]]


def visible(src, ch):
    return bool(html.unescape(text_of(src, ch)).strip())


def in_skip(n):
    p = n
    while p is not None:
        if p.tag in SKIP_TAGS or p.attrs.get('id') in SKIP_IDS or p.attrs.get('aria-hidden') == 'true':
            return True
        p = p.parent
    return False


def rich_only(n):
    """True if n contains only text and inline formatting tags (recursively)."""
    for ch in n.children:
        if is_text(ch):
            continue
        if ch.tag not in RICH or ch.attrs or not rich_only(ch):
            return False
    return True


def has_visible_text(src, n):
    for ch in n.children:
        if is_text(ch):
            if visible(src, ch):
                return True
        elif has_visible_text(src, ch):
            return True
    return False


LABELS = {
    'eyebrow': 'Eyebrow', 'display': 'Heading', 'serif': 'Heading (italic part)', 'lede': 'Intro text', 'btn': 'Button',
    'chip': 'Tag', 'k': 'Label', 'v': 'Value', 'l': 'Label', 'tag': 'Tagline', 'h1': 'Heading', 'h2': 'Heading', 'h3': 'Title',
    'p': 'Text', 'li': 'Item', 'a': 'Link', 'b': 'Bold text', 'strong': 'Number', 'summary': 'Question', 'label': 'Field label',
    'option': 'Option', 'span': 'Text', 'th': 'Column', 'mini': 'Small button', 'fnote': 'Note', 'sub': 'Subtitle', 'mn': 'Number',
    'out': 'Apply note', 'kicker': 'Kicker', 'title': 'Page title', 'i': 'Item',
}


def base_key(n):
    c = [x for x in n.cls() if x not in ('btn-dark', 'btn-line', 'btn-wa', 'btn-lime', 'g', 'c1', 'c2', 'c3', 'r2')]
    k = c[0] if c else n.tag
    return re.sub(r'[^a-z0-9]+', '_', k.lower()).strip('_') or n.tag


def label_for(key):
    root = re.sub(r'_\d+$', '', key)
    if root.endswith('_list'):
        lab = label_for(root[:-5])
        m = re.search(r'_(\d+)$', key)
        return f'{lab} list' + (f' {m.group(1)}' if m else '')
    parts = root.split('.')
    last = parts[-1]
    lab = LABELS.get(last, last.replace('_', ' ').capitalize())
    m = re.search(r'_(\d+)$', key)
    return f'{lab} {m.group(1)}' if m else lab


# ---------------------------------------------------------------- sections
def section_of(n):
    """Return the section name for node n, or None if outside editable areas."""
    p = n
    while p is not None:
        a, cl = p.attrs, p.cls()
        if p.tag == 'header' and 'nav' in cl:
            return 'nav'
        if p.tag == 'footer':
            return 'footer'
        if p.tag == 'title' or (p.tag == 'meta' and a.get('name') == 'description') or (p.tag == 'meta' and a.get('property') in ('og:title',)):
            return 'seo'
        if p.tag == 'div' and 'proof' in cl:
            return 'hero'
        if p.tag == 'section':
            sid = a.get('id')
            view = p.parent
            while view is not None and not (view.tag == 'div' and 'view' in view.cls()):
                view = view.parent
            vid = view.attrs.get('id') if view else None
            if sid == 'reels':
                return 'reels-intro'
            if sid:
                return sid
            if 'wk-hero' in cl:
                return 'work-hero'
            if vid == 'view-work':
                return 'work-cta'
            if 'hero' in cl and vid == 'view-home':
                return 'hero'
            if 'hero' in cl and vid == 'view-lab':
                return 'lab-hero'
            return None
        p = p.parent
    return None


SECTION_ORDER = ['seo', 'nav', 'hero', 'reels-intro', 'services', 'engine', 'process', 'about', 'results', 'contact',
                 'lab-hero', 'lab-test', 'lab-tracks', 'lab-curriculum', 'lab-planner', 'lab-who', 'lab-faq', 'lab-waitlist',
                 'work-hero', 'work-furniture', 'work-testing', 'work-leads', 'work-course', 'work-cta', 'footer']
PAGE_OF = {s: ('Home' if s in ('nav', 'hero', 'reels-intro', 'services', 'engine', 'process', 'about', 'results', 'contact')
               else 'Lab' if s.startswith('lab-') else 'Work' if s.startswith('work-') else 'All pages') for s in SECTION_ORDER}
SECTION_LABEL = {'seo': 'SEO (title, description)', 'nav': 'Top menu', 'hero': 'Hero + proof numbers', 'reels-intro': 'Reels intro',
                 'work-cta': 'Bottom call to action', 'lab-hero': 'Lab hero', 'work-hero': 'Case studies intro'}


# ---------------------------------------------------------------- field collection
class Collector:
    """Collects fields for one scope (a section, or one list item)."""

    def __init__(self, src):
        self.src = src
        self.fields = []      # field defs, in document order
        self.values = {}      # key -> value
        self.marks = []       # (offset, insert_text)
        self.used = {}
        self.list_nodes = set()
        self.attr_nodes = {}   # id(node) -> set of attrs that are fields

    def key(self, base):
        n = self.used.get(base, 0) + 1
        self.used[base] = n
        return base if n == 1 else f'{base}_{n}'


def collect(src, n, col, prefix, list_path, templates, depth=0):
    """Walk n's children, adding fields to col. prefix: 'sec:' at page level, '' in list items."""
    for ch in n.children:
        if is_text(ch):
            continue
        if in_skip(ch):
            continue
        process(src, ch, col, prefix, list_path, templates, depth)


def attr_fields(src, n, col, prefix):
    pairs = []
    for at in ATTRS:
        if at not in n.attrs:
            continue
        v = n.attrs[at] or ''
        if at == 'href' and (v.startswith('#') or v.startswith('/') or not v):
            continue
        if at == 'value' and n.tag != 'input':
            continue
        if at == 'value' and n.attrs.get('type') not in ('radio', 'checkbox'):
            continue
        if at == 'aria-label' and n.tag not in ('a', 'button', 'div') :
            continue
        if at == 'aria-label' and n.tag in ('a', 'button') and n.attrs.get('class') and 'brand' in n.attrs.get('class'):
            continue
        base = base_key(n) + '_' + {'href': 'link', 'src': 'image', 'alt': 'alt', 'placeholder': 'placeholder', 'value': 'value',
                                     'data-copy': 'copy', 'aria-label': 'aria'}[at]
        k = col.key(base)
        typ = 'image' if at == 'src' else 'url' if at == 'href' else 'text'
        col.fields.append({'key': k, 'type': typ, 'attr': at, 'label': label_for(k).replace(' link', ' link'), 'required': at in ('src', 'href')})
        col.values[k] = v
        pairs.append(f'{at}={prefix}{k}')
        col.attr_nodes.setdefault(id(n), set()).add(at)
    if n.tag == 'meta' and 'content' in n.attrs:
        k = col.key('description' if n.attrs.get('name') == 'description' else 'og_title')
        col.fields.append({'key': k, 'type': 'text', 'attr': 'content', 'label': 'Description' if 'desc' in k else 'Share title', 'required': True})
        col.values[k] = n.attrs['content']
        pairs.append(f'content={prefix}{k}')
    if pairs:
        ins_at = n.open_end - (2 if getattr(n, 'selfclosing', False) or src[n.open_end - 2] == '/' else 1)
        col.marks.append((ins_at, f' data-c-a="{"|".join(pairs)}"'))


def icon_field(src, n, col, prefix):
    """<svg><use href="#i-x"/></svg> -> icon field on the <use>."""
    for u in n.children:
        if not is_text(u) and u.tag == 'use' and (u.attrs.get('href') or '').startswith('#i-'):
            k = col.key('icon')
            col.fields.append({'key': k, 'type': 'icon', 'attr': 'href', 'label': label_for(k).replace('Icon', 'Icon'), 'required': True})
            col.values[k] = u.attrs['href']
            ins_at = u.open_end - (2 if src[u.open_end - 2] == '/' else 1)
            col.marks.append((ins_at, f' data-c-a="href={prefix}{k}"'))
            col.attr_nodes.setdefault(id(u), set()).add('href')


def item_signature(src, n, col_values):
    """Structure of an item with field values blanked, to check items share one template."""
    s = src[n.start:n.end]
    s = re.sub(r'>[^<]*<', '><', s)
    s = re.sub(r'(href|src|alt|placeholder|value|data-copy|aria-label)="[^"]*"', r'\1=""', s)
    return s


def try_list(src, n, col, prefix, list_path, templates, depth):
    """If n's element children repeat with one shape, make n a list. Returns True if done."""
    kids = [c for c in n.children if not is_text(c)]
    if len(kids) < 2 or n.tag in ('select', 'p', 'h1', 'h2', 'h3', 'label') or in_skip(n):
        return False
    if any(is_text(c) and visible(src, c) for c in n.children):
        return False
    sig0 = (kids[0].tag, tuple(kids[0].cls()))
    if any((k.tag, tuple(k.cls())) != sig0 for k in kids):
        return False
    # every item must contain something editable
    items = []
    for k in kids:
        ic = Collector(src)
        sub_templates = {}
        process(src, k, ic, '', None, sub_templates, depth + 1, as_item_root=True)
        if not ic.fields:
            return False
        items.append((k, ic, sub_templates))
    shapes = {json.dumps([(f['key'], f['type']) for f in ic.fields]) for _, ic, _ in items}
    if len(shapes) != 1:
        return False
    # same markup apart from values (nested list contents excluded)
    def sig(node, ic):
        if is_text(node):
            return ''
        fa = ic.attr_nodes.get(id(node), set())
        at = sorted((k, '' if k in fa else (v or '')) for k, v in node.attrs.items() if k != 'open')
        inner = '' if id(node) in ic.list_nodes else ''.join(sig(c, ic) for c in node.children)
        return f'<{node.tag} {at}>{inner}</{node.tag}>'
    sigs = {sig(k, ic) for k, ic, _ in items}
    if len(sigs) != 1:
        return False

    base = base_key(kids[0]) + '_list'
    k_list = col.key(base)
    col.list_nodes.add(id(n))
    path = (list_path + '>' if list_path else '') + k_list
    first, ic0, sub0 = items[0]
    # separators (text between items) - kept so inline layouts render byte-identical
    texts = [c for c in n.children if is_text(c)]
    pre = src[n.open_end:kids[0].start]
    sep = src[kids[0].end:kids[1].start]
    suf = src[kids[-1].end:n.close_start]
    template = apply_marks(src, first.start, first.end, ic0.marks)
    first_open = 'open' in first.attrs
    if any('open' in k.attrs for k in kids[1:]) and not first_open:
        return False
    if first_open:
        template = re.sub(r'^(<details[^>]*?) open(?=[ >])', r'\1', template)
    templates[path] = {'item': template, 'pre': pre, 'sep': sep, 'suf': suf, **({'firstOpen': True} if first_open else {})}
    for p_, t_ in sub0.items():
        templates[path + '>' + p_] = t_
    item_fields = ic0.fields
    col.fields.append({'key': k_list, 'type': 'list', 'label': label_for(k_list),
                       'item': item_fields, 'template': path})
    col.values[k_list] = [ic.values for _, ic, _ in items]
    # marks: list container + each item's relative marks (kept in the page so the static file
    # stays the template source and the page renders identically without the Worker)
    ins_at = n.open_end - 1
    col.marks.append((ins_at, f' data-c-list="{prefix}{k_list}"'))
    for _, ic, _ in items:
        col.marks.extend(ic.marks)
    return True


def process(src, n, col, prefix, list_path, templates, depth, as_item_root=False):
    if in_skip(n):
        return
    if n.tag in ('svg',):
        return
    # icons inside the element
    icons_here = [c for c in n.children if not is_text(c) and c.tag == 'svg']
    attr_fields(src, n, col, prefix)

    if n.tag in VOID or getattr(n, 'selfclosing', False):
        return

    if not as_item_root and try_list(src, n, col, prefix, list_path, templates, depth):
        return

    direct_text = [c for c in n.children if is_text(c) and visible(src, c)]
    if direct_text or (n.children and rich_only(n) and has_visible_text(src, n)):
        if rich_only(n):
            # whole element is one field
            k = col.key(base_key(n))
            val = src[n.open_end:n.close_start]
            col.fields.append({'key': k, 'type': 'rich' if '<' in val else 'text', 'label': label_for(k), 'required': True})
            col.values[k] = val
            ins_at = n.open_end - 1
            col.marks.append((ins_at, f' data-c="{prefix}{k}"'))
            return
        # mixed: wrap each visible text run (with adjacent rich tags) in a span
        runs, cur = [], []
        for ch in n.children:
            if is_text(ch) or (ch.tag in RICH and not ch.attrs and rich_only(ch)):
                cur.append(ch)
            else:
                if cur:
                    runs.append(cur)
                cur = []
        if cur:
            runs.append(cur)
        for run in runs:
            a = run[0][1] if is_text(run[0]) else run[0].start
            b = run[-1][2] if is_text(run[-1]) else run[-1].end
            raw = src[a:b]
            if not html.unescape(re.sub('<[^>]+>', '', raw)).strip():
                continue
            # keep outer whitespace outside the wrapper
            lead = len(raw) - len(raw.lstrip())
            trail = len(raw) - len(raw.rstrip())
            a2, b2 = a + lead, b - trail
            k = col.key(base_key(n))
            val = src[a2:b2]
            col.fields.append({'key': k, 'type': 'rich' if '<' in val else 'text', 'label': label_for(k), 'required': True})
            col.values[k] = val
            col.marks.append((a2, f'<ao-t data-c="{prefix}{k}">'))
            col.marks.append((b2, '</ao-t>'))
        for ch in n.children:
            if not is_text(ch) and not (ch.tag in RICH and not ch.attrs):
                if ch.tag == 'svg':
                    icon_field(src, ch, col, prefix)
                else:
                    process(src, ch, col, prefix, list_path, templates, depth)
        return

    for ch in n.children:
        if is_text(ch):
            continue
        if ch.tag == 'svg':
            icon_field(src, ch, col, prefix)
            continue
        process(src, ch, col, prefix, list_path, templates, depth)


def apply_marks(src, a, b, marks):
    """Return src[a:b] with marks inserted (only marks inside the range)."""
    out, pos = [], a
    for off, txt in sorted([m for m in marks if a <= m[0] <= b], key=lambda m: (m[0], 0 if m[1].startswith('</') else 1)):
        out.append(src[pos:off])
        out.append(txt)
        pos = off
    out.append(src[pos:b])
    return ''.join(out)


# ---------------------------------------------------------------- main
def main():
    src = strip_markers(SRC.read_text(encoding='utf-8'))
    t = Tree(src)
    t.feed(src)
    t.close()

    sections = {}   # name -> Collector
    templates = {}

    def walk(n):
        for ch in n.children:
            if is_text(ch):
                continue
            sec = section_of(ch)
            if sec and section_of(ch.parent) != sec:
                # ch is the root element of a section scope
                col = sections.setdefault(sec, Collector(src))
                if ch.tag == 'title':
                    k = col.key('title')
                    col.fields.append({'key': k, 'type': 'text', 'label': 'Page title', 'required': True})
                    col.values[k] = src[ch.open_end:ch.close_start]
                    col.marks.append((ch.open_end - 1, f' data-c="{sec}:{k}"'))
                elif ch.tag == 'meta':
                    attr_fields(src, ch, col, sec + ':')
                else:
                    sub = {}
                    process(src, ch, col, sec + ':', None, sub, 0)
                    for p_, v in sub.items():
                        templates[sec + ':' + p_] = v
                continue
            walk(ch)

    walk(t.root)

    all_marks = []
    for col in sections.values():
        all_marks.extend(col.marks)
    # nested list item marks were already added to their parent collector; de-duplicate
    seen, uniq = set(), []
    for m in all_marks:
        if m not in seen:
            seen.add(m)
            uniq.append(m)
    out = apply_marks(src, 0, len(src), uniq)

    # sanity: stripping markers gives the original back
    assert strip_markers(out) == src, 'marker round-trip failed'
    SRC.write_text(out, encoding='utf-8')

    defs = []
    for s in SECTION_ORDER:
        if s not in sections:
            continue
        defs.append({'name': s, 'page': PAGE_OF[s], 'label': SECTION_LABEL.get(s, s.replace('lab-', 'Lab: ').replace('work-', 'Case: ').replace('-', ' ').capitalize()),
                     'fields': sections[s].fields})
    missing = [s for s in sections if s not in SECTION_ORDER]
    if missing:
        print('WARNING sections not in order list:', missing, file=sys.stderr)

    gen = ROOT / 'src/content/generated.ts'
    gen.write_text(
        '// GENERATED by scripts/mark_content.py from public/index.html. Do not edit by hand.\n'
        '/* eslint-disable */\n'
        f'export const SECTION_DEFS = {json.dumps(defs, ensure_ascii=False, indent=1)} as const;\n\n'
        f'export const LIST_TEMPLATES: Record<string, {{ item: string; pre: string; sep: string; suf: string; firstOpen?: boolean }}> = {json.dumps(templates, ensure_ascii=False, indent=1)};\n',
        encoding='utf-8')

    seed = ROOT / 'migrations/0003_seed_content.sql'
    lines = ['-- 0003: GENERATED by scripts/mark_content.py. Exact current site text, links and images (F10 seed).']
    for d in defs:
        data = json.dumps(sections[d['name']].values, ensure_ascii=False, separators=(',', ':'))
        q = data.replace("'", "''")
        lines.append(f"INSERT INTO site_content (section, data, version, updated_by) VALUES ('{d['name']}', '{q}', 1, 'seed');")
        lines.append(f"INSERT INTO site_content_history (section, version, data, saved_by) VALUES ('{d['name']}', 1, '{q}', 'seed');")
    seed.write_text('\n'.join(lines) + '\n', encoding='utf-8')

    total = sum(len(sections[d['name']].fields) for d in defs)
    print(f'sections: {len(defs)}  top-level fields: {total}  list templates: {len(templates)}')
    for d in defs:
        f = sections[d['name']].fields
        lists = [x['key'] for x in f if x['type'] == 'list']
        print(f"  {d['name']:16} {len(f):3} fields  lists: {', '.join(lists) or '-'}")


if __name__ == '__main__':
    main()
