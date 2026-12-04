"""Phase 0: split source/original.html into public/index.html, css/site.css, js/site.js.

- Every base64 image is replaced by its extracted file (run extract-images.mjs first).
- Google Fonts are swapped for self-hosted @fontsource woff2 (latin + latin-ext).
- Nothing else in markup, CSS or JS is changed.
Usage: python3 scripts/split_site.py
"""
import hashlib, json, re, shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "source/original.html"
PUB = ROOT / "public"
s = SRC.read_text(encoding="utf-8")

# 1. images -> files (keyed by the same sha1 prefix as extract-images.mjs)
imap = {e["key"]: e["file"] for e in json.loads((ROOT / "scripts/image-map.json").read_text())}
def img(m):
    key = hashlib.sha1(m.group(2).encode()).hexdigest()[:8]
    return imap[key]
s, n = re.subn(r"data:image/([a-z+]+);base64,([A-Za-z0-9+/=]+)", img, s)
assert n == 12, f"expected 12 images, replaced {n}"

# 2. favicon -> file
fav = re.search(r'<link rel="icon" href="data:image/svg\+xml,([^"]+)">', s)
from urllib.parse import unquote
(PUB / "favicon.svg").write_text(unquote(fav.group(1)), encoding="utf-8")
s = s.replace(fav.group(0), '<link rel="icon" href="/favicon.svg" type="image/svg+xml">')

# 3. fonts: drop Google Fonts, add self-hosted
s = re.sub(r'\s*<link rel="preconnect" href="https://fonts\.(googleapis|gstatic)\.com"[^>]*>', "", s)
s = re.sub(r'\s*<link rel="stylesheet" href="https://fonts\.googleapis\.com[^"]*">', "", s)

FONTS = [("barlow-condensed", ["600", "700", "800"]),
         ("instrument-serif", ["400", "400-italic"]),
         ("manrope", ["400", "500", "600", "700", "800"]),
         ("jetbrains-mono", ["400", "500"])]
fdir = PUB / "fonts"; fdir.mkdir(parents=True, exist_ok=True)
css_out = []
for pkg, weights in FONTS:
    base = ROOT / "node_modules/@fontsource" / pkg
    for w in weights:
        for sub in ("latin-ext", "latin"):
            css = (base / f"{sub}-{w}.css").read_text()
            for f in re.findall(r"url\(\./files/([^)]+\.woff2)\)", css):
                shutil.copy(base / "files" / f, fdir / f)
            css = re.sub(r", url\(\./files/[^)]+\.woff\) format\('woff'\)", "", css)
            css_out.append(css.replace("url(./files/", "url(/fonts/"))
(PUB / "css").mkdir(exist_ok=True)
(PUB / "css/fonts.css").write_text("\n".join(css_out), encoding="utf-8")

# 4. CSS and JS out of the page
style = re.search(r"<style>(.*?)</style>", s, re.S)
(PUB / "css/site.css").write_text(style.group(1).strip() + "\n", encoding="utf-8")
s = s.replace(style.group(0),
    '<link rel="preload" href="/fonts/barlow-condensed-latin-800-normal.woff2" as="font" type="font/woff2" crossorigin>\n'
    '<link rel="stylesheet" href="/css/fonts.css">\n<link rel="stylesheet" href="/css/site.css">')

script = re.search(r"<script>(.*?)</script>", s, re.S)
(PUB / "js").mkdir(exist_ok=True)
(PUB / "js/site.js").write_text(script.group(1).strip() + "\n", encoding="utf-8")
s = s.replace(script.group(0), '<script src="/js/site.js"></script>')

assert "base64" not in s and "fonts.googleapis" not in s
(PUB / "index.html").write_text(s, encoding="utf-8")
print("index.html", len(s), "bytes; css", len(style.group(1)), "; js", len(script.group(1)))
