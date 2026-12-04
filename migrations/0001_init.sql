-- 0001: all tables (spec v1.1, Schema.md)
CREATE TABLE leads (
  id TEXT PRIMARY KEY,
  form TEXT NOT NULL CHECK (form IN ('audit','waitlist')),
  name TEXT NOT NULL,
  contact TEXT,
  brand TEXT, site TEXT, spend TEXT, issue TEXT, note TEXT,
  track TEXT, role TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','won','lost')),
  admin_note TEXT,
  source_page TEXT, user_agent TEXT, ip_hash TEXT,
  email_sent INTEGER NOT NULL DEFAULT 0,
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
  body_html TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 0,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_posts_pub ON posts(published, published_at DESC);

CREATE TABLE reels (
  id TEXT PRIMARY KEY,
  ep TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  duration TEXT,
  thumb_url TEXT NOT NULL,
  video_url TEXT,
  sort INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE rate_limits (
  ip_hash TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (ip_hash, window_start)
);

CREATE TABLE site_content (
  section TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT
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
