# asif originals PWA

Mahmud Hasan Asif's portfolio PWA (asiforiginals.online). Cloudflare Workers + Hono + D1 + R2 + Cloudflare Access.

- Spec is in `/docs` (mirror of the `asif-originals-pwa` skill). Read `docs/README.md` and the doc for the area you touch before coding.
- Build only what `docs/PRD.md` lists. Follow `docs/Plan.md` order.
- Any new feature or change: follow `docs/ChangeProtocol.md` first, update `/docs` in the same commit, and propose the matching skill edit.
- `source/original.html` is the untouched original. Never edit it. Regenerate `public/` with `npm run extract-images` then `npm run build:site` only if the original changes.
- After any change to `public/index.html` markup, run `npm run mark-content` (re-marks editable fields, regenerates `src/content/generated.ts`). Never edit an applied migration: if seed content must change, add a new migration.
- Talk to Mahmud in Bangla, short and direct. Site copy is English, no em-dashes.
