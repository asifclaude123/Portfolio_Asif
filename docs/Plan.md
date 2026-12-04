# 6. Plan.md: Build order
Tick in `/docs/Plan.md` as you go. Do not skip ahead.

**Phase 0: Assets**
- [x] Copy `asiforiginals-site.html` into repo as `/source/original.html` (never edited).
- [x] `scripts/extract-images.mjs`: decode all 12 `data:image/webp;base64` blobs to `public/img/` with meaningful names; write a map file. Verify count = 12 and bytes match.
- [x] Split into `index.html`, `css/site.css`, `js/site.js`; replace data URIs with file paths; swap Google Fonts for self-hosted.
  - Result: 12 occurrences = 9 unique files (reels 01, 04, 06 reuse the lab, about and reel-02 photos). Case 04 (course) has no screenshot in the original.
- [x] Done when: the split site looks pixel-identical to the original in a side-by-side screenshot at 390px and 1440px. (Checked 2026-12-05: Home, Lab, Work at 390 and 1440 identical; only sub-pixel image decode noise.)

**Phase 1: Infra**
- [x] GitHub repo, Worker project, `wrangler.jsonc` with assets, D1, R2 bindings. Lock versions in TRD. (R2 binding added once the `asif-media` bucket exists.)
- [x] Connect Workers Builds to GitHub, deploy static site to `*.workers.dev`. (Live 2026-12-05 at asif-originals.asifmhofficial-21.workers.dev; `workers_dev: true` set in config so deploys keep the URL on.)
- Done when: static site live on workers.dev.

**Phase 2: Database + auth (no UI work before this is done)**
- [x] Migrations 0001 (all tables incl. v1.1) and 0002 (reels) applied locally and remote. (Remote checked 2026-12-05: 7 tables.) Deploy command `npm run deploy` applies pending migrations before each deploy.
  - 0003 (seed site_content) moves to Phase 4: its data comes from the section schemas written there.
- [x] Worker JWT check middleware (`src/lib/access.ts`), tested with signed test tokens.
- [ ] Cloudflare Access app on `/admin*` + `/api/admin/*`, policy = info@ + Gmail. Moved to Phase 7: an Access app for a path needs the domain on Cloudflare; on workers.dev Access can only lock the whole Worker. Mahmud chose to add the domain at launch.
- Done when: `/api/admin/leads` returns 403 without login and 200 with login. (Live: 403 confirmed. 200-with-login proven in tests; live login check in Phase 7.)

**Phase 3: API**
- [x] `/api/leads` (validation, honeypot, rate limit), `/api/reels`, admin CRUD, upload, CSV.
- Done when: every endpoint has a passing request test (vitest + `@cloudflare/vitest-plugin`). (2026-12-05: 17/17 pass.)

**Phase 4: Public wiring**
- [ ] Write `src/content/sections.ts` and migration `0003_seed_content.sql` (exact current text, links, images).
- [ ] Mark every editable element in `index.html` with `data-c*` attributes; Worker HTMLRewriter render from `site_content` with fallback. Check: seeded render is pixel-identical to Phase 0.
- [x] Forms post to API with offline queue (Journeys A, B), email alert code (F11; `send_email` binding `ALERT_EMAIL` added in Phase 7). Reels from API (Journey C). Honeypot field `website2` added to both forms.
- [x] Insights list + post SSR, nav link, 404.
- Done when: submitting both forms creates rows; reels render from DB.

**Phase 5: Admin UI**
- [ ] Leads, Site content, Insights, Reels tabs per AppFlow D with all edge states.
- Done when: Mahmud changes a hero line, an image and an FAQ item from admin and sees them live in under a minute, then restores the old version.

**Phase 6: PWA + SEO**
- [ ] Manifest, icons (192, 512, maskable, apple-touch) from profile image, `sw.js`, offline page, sitemap, robots, meta.
- Done when: Lighthouse installable + Performance ≥ 90 mobile.

**Phase 7: Launch**
- [ ] Email Service: onboard `asiforiginals.online` as sender, add `"send_email": [{ "name": "ALERT_EMAIL" }]` to wrangler.jsonc, test one lead alert.
- [ ] Cloudflare Access app (moved from Phase 2) + set `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` vars; check `/api/admin/me` returns 200 after login.
- [ ] Connect `asiforiginals.online` as custom domain, redirect workers.dev → domain, Web Analytics on.
- [ ] Email Routing: create `info@asiforiginals.online` → forward to Mahmud's Gmail, verify destination, test one lead alert. (The email alert can be tested on workers.dev only after the domain is on Cloudflare.)
- [ ] Final check: forms, admin, offline mode, install on phone.
