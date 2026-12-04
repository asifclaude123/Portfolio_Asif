// F11: email alert to Mahmud for every new lead.
// Uses the Email Service `send_email` binding (structured `send()` form, the one Cloudflare
// recommends for new code). The binding is added in Phase 7, once asiforiginals.online is on
// Cloudflare. Until then, or on any failure, the lead stays saved and email_sent stays 0.
import type { Env } from '../index';

export type EmailBinding = {
  send(msg: { to: string | string[]; from: string | { email: string; name?: string }; subject: string; text?: string; html?: string; replyTo?: string }): Promise<unknown>;
};

const LABELS: Record<string, string> = {
  name: 'Name', brand: 'Brand', site: 'Website', spend: 'Monthly ad spend', issue: 'Biggest problem', note: 'Notes',
  contact: 'Contact', track: 'Interested in', role: 'I am a', source_page: 'Page',
};
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export async function sendLeadAlert(env: Env, id: string, lead: Record<string, string | undefined>): Promise<boolean> {
  if (!env.ALERT_EMAIL || !env.ALERT_TO || !env.ALERT_FROM) return false;
  const kind = lead.form === 'audit' ? 'Growth audit request' : 'Lab waitlist';
  const rows = Object.entries(LABELS).filter(([k]) => lead[k]).map(([k, l]) => [l, String(lead[k])]);
  const text = `${kind}\n\n${rows.map(([l, v]) => `${l}: ${v}`).join('\n')}\n\nOpen admin: ${env.SITE_URL}/admin#leads/${id}`;
  const html = `<h2 style="font-family:sans-serif">${esc(kind)}</h2><table style="font-family:sans-serif;border-collapse:collapse">${rows
    .map(([l, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#5B6559">${esc(l)}</td><td style="padding:4px 0"><b>${esc(v)}</b></td></tr>`)
    .join('')}</table><p style="font-family:sans-serif"><a href="${esc(env.SITE_URL)}/admin#leads/${esc(id)}">Open in admin</a></p>`;
  try {
    await env.ALERT_EMAIL.send({
      to: env.ALERT_TO,
      from: { email: env.ALERT_FROM, name: 'asif originals site' },
      subject: `New lead: ${kind} · ${lead.name ?? ''}`.slice(0, 180),
      text,
      html,
    });
    return true;
  } catch (e) {
    console.error('lead alert failed', e);
    return false;
  }
}
