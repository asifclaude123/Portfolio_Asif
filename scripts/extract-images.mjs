// Phase 0: pull every base64 image out of source/original.html, byte for byte.
// Usage: node scripts/extract-images.mjs
// Writes public/img/*.webp and scripts/image-map.json. No re-encoding.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

const src = readFileSync(new URL('../source/original.html', import.meta.url), 'utf8');
const outDir = new URL('../public/img/', import.meta.url);
mkdirSync(outDir, { recursive: true });

// Known images, keyed by sha1 of the base64 text (first 8 chars).
const NAMES = {
  a686ae29: 'hero-portrait',
  ab6de8e0: 'about-photo',
  d48a1e47: 'lab-photo',
  '879b7d13': 'work-furniture',
  ec5a64d9: 'work-testing',
  '6222004d': 'work-leads',
  '64ca3585': 'reel-02',
  d5605b2e: 'reel-03',
  '5f6a21d4': 'reel-05',
};

const re = /data:image\/([a-z+]+);base64,([A-Za-z0-9+/=]+)/g;
const map = [];
const written = new Map();
let m;
while ((m = re.exec(src))) {
  const [, type, b64] = m;
  const key = createHash('sha1').update(b64).digest('hex').slice(0, 8);
  const name = NAMES[key];
  if (!name) throw new Error(`Unknown image ${key} at ${m.index}`);
  const ext = type === 'jpeg' ? 'jpg' : type.replace('+xml', '');
  const file = `${name}.${ext}`;
  const bytes = Buffer.from(b64, 'base64');
  if (!written.has(file)) {
    writeFileSync(new URL(file, outDir), bytes);
    const back = readFileSync(new URL(file, outDir));
    if (!back.equals(bytes)) throw new Error(`Byte mismatch for ${file}`);
    if (type === 'webp' && back.subarray(8, 12).toString() !== 'WEBP') throw new Error(`${file} is not WebP`);
    written.set(file, bytes.length);
  }
  map.push({ index: m.index, key, file: `/img/${file}`, bytes: bytes.length });
}
writeFileSync(new URL('./image-map.json', import.meta.url), JSON.stringify(map, null, 2));
console.log(`occurrences: ${map.length}, unique files: ${written.size}`);
for (const [f, n] of written) console.log(`  ${f}  ${n} bytes`);
