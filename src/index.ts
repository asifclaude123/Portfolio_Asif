import { Hono } from 'hono';

export type Env = {
  ASSETS: Fetcher;
  SITE_URL: string;
};

const app = new Hono<{ Bindings: Env }>();

// Phase 1: health check only. API, admin, insights and media arrive in Phases 2-5.
app.get('/api/health', (c) => c.json({ ok: true }));

app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
