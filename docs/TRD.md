# 4. TRD.md: Technical requirements

**Architecture:** one Cloudflare Worker serves static assets + API + server-rendered Insights. Repo on GitHub, deployed by Cloudflare Workers Builds (Git integration) on push to `main`.

| Layer | Choice |
|---|---|
| Runtime | Cloudflare Workers, `compatibility_date` = setup day, `nodejs_compat` flag |
| Static assets | Workers Static Assets (`assets` binding, `public/`) |
| Router/API | Hono v4 |
| Tests | vitest 4 + `@cloudflare/vitest-plugin` (tests run inside workerd with local D1/R2) |
| Validation | Zod v3 + `@hono/zod-validator` |
| DB | Cloudflare D1 (SQLite), migrations via `wrangler d1 migrations` |
| Files | Cloudflare R2 bucket `asif-media` for uploaded images, served at `/media/*` through the Worker |
| Auth | Cloudflare Access (Zero Trust, free plan) with One-time PIN login on `/admin*` and `/api/admin/*`; policy allows `info@asiforiginals.online` + Mahmud's Gmail. Worker also verifies the `Cf-Access-Jwt-Assertion` JWT (team domain + AUD) |
| Email alert | Cloudflare Email Routing on `asiforiginals.online` (info@ forwards to Mahmud's Gmail and is a verified destination) + Worker `send_email` binding, message built with `mimetext` v3 |
| Site content render | Worker serves `index.html` through `HTMLRewriter`: elements marked `data-c="<section>.<field>"` (text/html), `data-c-img`, `data-c-href`, and `data-c-list` templates are filled from `site_content`. Each isolate keeps the content in memory for 15 s and drops it on save (no edge cache), so edits are live in under a minute. The static text in `index.html` stays as fallback if D1 fails. |
| Markdown | `marked` v15 + `sanitize-html` before storing rendered HTML |
| Frontend | Vanilla HTML/CSS/JS (ported file split into `index.html`, `css/site.css`, `js/site.js`). No framework. Admin: vanilla JS + same CSS. |
| PWA | Hand-written `sw.js` (no Workbox) |
| Tooling | Node 22 LTS, npm, TypeScript 5 for the Worker, Wrangler v4 |
| Fonts | `@fontsource/barlow-condensed`, `instrument-serif`, `manrope`, `jetbrains-mono` (woff2 copied into `public/fonts`) |

**Version rule:** at setup run `npm view <pkg> version` for each package, install that exact version inside the major listed above, commit `package-lock.json`, and write the exact numbers into the table below. After that, never upgrade a major without §7.

Locked versions (Phase 1, 2026-12-05): wrangler 4.171.0 · hono 4.13.23 · zod 3.25.76 · @hono/zod-validator 0.9.1 · marked 15.0.12 · sanitize-html 2.18.2 · mimetext 3.0.28 · typescript 5.9.3 · @cloudflare/workers-types 5.20261202.1 · @fontsource/* 5.3.0 · vitest 4.1.12 + @cloudflare/vitest-plugin 1.10.3 (Phase 3; replaces the deprecated `@cloudflare/vitest-pool-workers`, same team, renamed package). `.npmrc` sets `legacy-peer-deps=true` (npm 10 crashes resolving vitest's optional browser peers)

**API**
| Method | Path | Auth | Body / result |
|---|---|---|---|
| POST | `/api/leads` | public, no captcha, rate limit 5/10 min per IP (D1 counter or Rate Limiting binding) + honeypot field `website2` | `{form:"audit"|"waitlist", ...fields}` → `{id}` |
| GET | `/api/reels` | public, cache 5 min | published reels ordered |
| GET | `/insights`, `/insights/:slug` | public, HTML | |
| GET | `/media/:key` | public | R2 object, long cache |
| * | `/api/admin/leads`, `/leads/:id`, `/leads.csv` | Access | list/filter, update status+note, CSV |
| * | `/api/admin/posts`, `/posts/:id` | Access | CRUD |
| * | `/api/admin/reels`, `/reels/:id`, `/reels/order` | Access | CRUD + reorder |
| GET/PUT | `/api/admin/content/:section` | Access | read / save one section JSON (validated against that section's Zod schema) |
| GET/POST | `/api/admin/content/:section/history`, `/restore/:version` | Access | list versions, restore one |
| POST | `/api/admin/upload` | Access | image (webp/jpg/png, ≤ 5 MB) → R2 → `{url}` |

Errors: JSON `{error:{code,message}}`, codes 400/401/403/404/409/429/500.

**Service worker:** precache app shell (HTML, CSS, JS, fonts, 12 images, offline.html) with a versioned cache name; network-first for `/api/reels` and `/insights*`; cache-first for `/media/*` and fonts; never cache `/admin*` or `/api/admin/*`. Bump cache version on every deploy.

**Repo layout**
```
/docs            PRD.md AppFlow.md UI_Spec.md TRD.md Schema.md Plan.md CHANGELOG.md (copies of this skill's sections)
/public          index.html css/ js/ img/ fonts/ icons/ manifest.webmanifest sw.js offline.html robots.txt
/public/admin    index.html admin.js
/src             index.ts routes/ lib/ (worker)
/migrations      0001_init.sql ...
/scripts         extract-images.mjs
wrangler.jsonc  package.json  tsconfig.json
```

**Secrets/vars:** `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `SITE_URL`, `ALERT_TO=info@asiforiginals.online`, `ALERT_FROM=noreply@asiforiginals.online`, `IP_SALT`. Never commit secrets.

**Content model:** `src/content/sections.ts` defines one Zod schema per section (hero, reels-intro, services, engine, process, about, results, contact, lab-hero, lab-test, lab-tracks, lab-curriculum, lab-planner, lab-who, lab-faq, lab-waitlist, work-hero, work-furniture, work-testing, work-leads, work-course, footer, seo). The admin form is generated from these schemas, so a new field is added in one place.
