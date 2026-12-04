# 1. PRD.md: Product Requirements

**Goal:** Turn the existing single-file portfolio into an installable PWA with a backend, so Mahmud (Omnichannel Growth Strategist) can change any text, image, link or case study on the site, collect leads, publish insights and update reels himself, without touching code.

**Users**
- Visitor: D2C/eCom founder or recruiter. Wants proof, then a WhatsApp conversation.
- Lab visitor: junior media buyer / freelancer / student. Takes the test, uses the planner, joins the waitlist.
- Admin: Mahmud only.

**MVP features**
| ID | Feature | Notes |
|---|---|---|
| F1 | Port the 3 views 1:1: Home, MediaBuyers Lab, Work (case studies) | Same hash routes as today (`#lab`, `#lab-*`, `#work`, `#work-*`, everything else = Home). |
| F2 | PWA | Manifest, service worker, offline fallback page, installable on Android/desktop, iOS home-screen meta. |
| F3 | Audit form → saved as lead | Current fields kept. Save to DB **then** keep the existing WhatsApp hand-off and Copy button. |
| F4 | Lab waitlist form → saved as lead | Same pattern as F3. |
| F5 | Insights (blog) | Public list `/insights` and post page `/insights/:slug`, server-rendered HTML for SEO. Markdown body. |
| F6 | Reels managed from admin | Today `REELS` is hard-coded. Move to DB: episode, title, description, duration, thumbnail, optional video URL, order, published. |
| F7 | Admin panel `/admin` | Leads inbox (list, filter by form, mark status, export CSV), Site content editor (F10), Insights CRUD, Reels CRUD, image upload. |
| F8 | Lab tools stay client-side | Personality test and Scale Planner run in the browser, no backend. |
| F9 | Basic SEO | Title/description/OG per page, `sitemap.xml`, `robots.txt`, canonical to `https://asiforiginals.online`. |
| F10 | Site content editor | Every visible text, image, button link, list item and case study on Home, Lab and Work is editable from admin. Grouped by page → section. Save publishes in under 1 minute. Last 20 versions per section kept with one-click restore. Layout and design stay fixed (no page builder). |
| F11 | Lead email alert | Each new lead (audit or waitlist) is saved in admin **and** an email alert goes to `info@asiforiginals.online` with all fields. Email failure never blocks the visitor or the save. |

**Out of scope (do not build)**
- Public user accounts, sign-up, comments, likes.
- Payments, course checkout, booking/calendar.
- Emails to visitors, newsletters, SMS, push notifications (only the F11 alert to Mahmud is sent).
- Page builder: adding, removing or reordering sections, or changing layout/colours from admin.
- Multi-language site, dark mode.
- Analytics dashboards inside admin (use Cloudflare Web Analytics only).
- AI chat, any third-party widget not listed in TRD.

**Success:** Lighthouse PWA installable, Performance ≥ 90 on mobile; every form submission appears in admin; Mahmud can publish a post or reel with no code.
