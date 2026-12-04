import { Hono } from 'hono';
import { requireAccess, type AccessUser } from './lib/access';

export type Env = {
  ASSETS: Fetcher;
  DB: D1Database;
  SITE_URL: string;
  ACCESS_TEAM_DOMAIN: string; // e.g. asiforiginals.cloudflareaccess.com
  ACCESS_AUD: string; // Access application AUD tag
  ADMIN_EMAILS: string; // comma separated
};

const app = new Hono<{ Bindings: Env; Variables: { user: AccessUser } }>();

app.get('/api/health', (c) => c.json({ ok: true }));

// Phase 2: everything admin sits behind Cloudflare Access + JWT check.
app.use('/api/admin/*', requireAccess);
app.use('/admin', requireAccess);
app.use('/admin/*', requireAccess);

app.get('/api/admin/me', (c) => c.json({ email: c.get('user').email }));

// Minimal list used for the Phase 2 "Done when" check. Filters, status update and CSV come in Phase 3.
app.get('/api/admin/leads', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM leads ORDER BY created_at DESC LIMIT 200').all();
  return c.json({ leads: results });
});

app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
