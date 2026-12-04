# 5. Schema.md: Database (D1)

```sql
CREATE TABLE leads (
  id TEXT PRIMARY KEY,                 -- uuid
  form TEXT NOT NULL CHECK (form IN ('audit','waitlist')),
  name TEXT NOT NULL,
  contact TEXT,                        -- waitlist: phone/email
  brand TEXT, site TEXT, spend TEXT, issue TEXT, note TEXT,   -- audit
  track TEXT, role TEXT,               -- waitlist
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','won','lost')),
  admin_note TEXT,
  source_page TEXT, user_agent TEXT, ip_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_leads_form_status ON leads(form, status, created_at DESC);

CREATE TABLE posts (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  excerpt TEXT,
  cover_url TEXT,
  body_md TEXT NOT NULL,
  body_html TEXT NOT NULL,             -- sanitized render of body_md
  published INTEGER NOT NULL DEFAULT 0,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_posts_pub ON posts(published, published_at DESC);

CREATE TABLE reels (
  id TEXT PRIMARY KEY,
  ep TEXT NOT NULL,                    -- "Ep 01"
  title TEXT NOT NULL,
  description TEXT,
  duration TEXT,                       -- "0:58"
  thumb_url TEXT NOT NULL,
  video_url TEXT,
  sort INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE rate_limits (ip_hash TEXT NOT NULL, window_start INTEGER NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (ip_hash, window_start));

-- v1.1
CREATE TABLE site_content (
  section TEXT PRIMARY KEY,            -- e.g. 'hero', 'lab-faq', 'work-furniture'
  data TEXT NOT NULL,                  -- JSON matching the section's Zod schema
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT                      -- Access email
);
CREATE TABLE site_content_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  section TEXT NOT NULL REFERENCES site_content(section),
  version INTEGER NOT NULL,
  data TEXT NOT NULL,
  saved_at TEXT NOT NULL DEFAULT (datetime('now')),
  saved_by TEXT,
  UNIQUE (section, version)
);
-- keep only the last 20 rows per section (delete older on save)

ALTER TABLE leads ADD COLUMN email_sent INTEGER NOT NULL DEFAULT 0;
```
- Foreign key: `site_content_history.section` → `site_content.section`. Other tables are independent.
- Seed: migration `0003_seed_content.sql` fills every section with the exact current text, links and image paths from the original HTML, so the site looks identical on day one.
- Seed: migration `0002_seed_reels.sql` inserts the 6 current reels (Ep 01–06, same text, `thumb_url` = extracted `/img/reel-0N.webp`).
- IP is stored only as SHA-256 hash with a secret salt.

**Access rules**
- Public: INSERT leads (via API only), SELECT published posts/reels.
- Admin (valid Access JWT for an allowed email): everything.
- Public never reads `site_content` directly; only the Worker's HTML render does.
- D1 is never exposed to the browser; all access through the Worker.
