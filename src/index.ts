import { Hono } from 'hono';
import { requireAccess, type AccessUser } from './lib/access';
import { fail } from './lib/util';
import pub from './routes/public';
import admin from './routes/admin';
import ins from './routes/insights';
import type { EmailBinding } from './lib/alert';

export type Env = {
  ASSETS: Fetcher;
  DB: D1Database;
  MEDIA?: R2Bucket; // bound once the asif-media bucket exists
  SITE_URL: string;
  ACCESS_TEAM_DOMAIN: string; // e.g. asiforiginals.cloudflareaccess.com
  ACCESS_AUD: string; // Access application AUD tag
  ADMIN_EMAILS: string; // comma separated
  IP_SALT?: string; // secret
  ALERT_EMAIL?: EmailBinding; // send_email binding, added in Phase 7
  ALERT_TO?: string;
  ALERT_FROM?: string;
};
export type AppEnv = { Bindings: Env; Variables: { user: AccessUser } };

const app = new Hono<AppEnv>();

app.get('/api/health', (c) => c.json({ ok: true }));

// Everything admin sits behind Cloudflare Access + JWT check.
app.use('/api/admin/*', requireAccess);
app.use('/admin', requireAccess);
app.use('/admin/*', requireAccess);
app.route('/api/admin', admin);

app.route('/', pub);
app.route('/', ins);

app.all('/api/*', (c) => fail(c, 404, 'Not found'));
app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

app.onError((err, c) => {
  console.error(err);
  return fail(c, 500, 'Something went wrong');
});

export default app;
