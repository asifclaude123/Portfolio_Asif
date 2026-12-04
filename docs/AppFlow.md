# 2. AppFlow.md: Screens and journeys

**Public routes**
| Route | Screen |
|---|---|
| `/` + hash | Single page app shell. `#lab*` shows Lab view, `#work*` shows Work view, else Home. Hash targets scroll into view (existing `route()` logic). |
| `/insights` | Post list (newest first, published only). |
| `/insights/:slug` | Post page. Unknown/unpublished slug → 404 page. |
| `/offline.html` | Shown by SW when offline and page not cached. |
| `/admin` | Admin SPA, behind Cloudflare Access. |

Nav: add one link **Insights** → `/insights`. Everything else in nav unchanged.

**Journey A: Audit lead (Home → Contact)**
1. Fill name, brand, site, spend (radio), issue (select), note.
2. Submit → client validation (existing messages). Invalid → inline error in `#auditErr`, no request.
3. Valid → `POST /api/leads` with `form:"audit"`. Button shows "Sending…" and is disabled.
4. 200 → show existing result card (WhatsApp button + Copy). Server sends the F11 email alert after saving; if it fails, log it and set `email_sent=0` (admin shows a small "email failed" tag), the visitor sees nothing. Network/500 error → still show the result card (WhatsApp works without backend) and save the payload in IndexedDB queue; SW retries with Background Sync, else retry on next page load.
5. 429 (rate limit) → show "Too many tries. Please use WhatsApp." with the WhatsApp button.

**Journey B: Lab waitlist** - same as A with `form:"waitlist"` (name, contact, track, role).

**Journey C: Reels** - Home loads `GET /api/reels` (published, ordered). On failure use the cached copy; if none, hide the rail and keep the "Contact now" button. Tap tile → video URL if set, else WhatsApp link (current behaviour).

**Journey D: Admin**
1. Open `/admin` → Cloudflare Access login: type email → 6-digit code arrives in that inbox → enter code → in. Allowed emails: `info@asiforiginals.online` and Mahmud's personal Gmail. No password. Session lasts 7 days.
2. Tabs: Leads | Site content | Insights | Reels.
3. Leads: table, filter by form + status (new / contacted / won / lost), click row → detail, change status, notes. Export CSV.
4. Insights: list → New/Edit (title, slug auto from title and editable, excerpt, cover image upload, markdown body with preview, published toggle) → Save. Slug clash → error "Slug already used". Delete asks to confirm.
5. Reels: list with drag order → New/Edit → Save.
5b. Site content: pick page (Home / Lab / Work) → section list in page order → form with one field per text (plain text or short rich text: bold, italic, link, line break), image fields (upload or keep), link fields, and repeatable lists (add / remove / reorder items, e.g. FAQ, case studies, services). Live preview pane of that section. Save → confirmation "Live in under a minute". History button → list of last 20 versions → Restore. Leaving with unsaved changes asks to confirm. Required field empty → inline error, no save.
6. Any API 401/403 → message "Session expired, reload to log in again".

**Edge states (every list):** loading skeleton, empty state text, error with Retry.
