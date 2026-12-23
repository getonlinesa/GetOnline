// Cloudflare Worker for the Visit <Town> sites: anonymous tracking counts and email booking requests.
// NOT DEPLOYED YET. To switch it on:
//   1. Create a D1 database and run schema.sql against it.
//   2. Deploy this worker with bindings: DB (D1), TURNSTILE_SECRET, RESEND_API_KEY, FROM_EMAIL, SITE_NAME, ALLOWED_ORIGINS (comma-separated),
//      and BUSINESS_EMAILS (JSON map slug -> email, so the address is never taken from the browser).
//   3. In data/site.json set endpoints.track to https://<worker>/t, endpoints.booking to https://<worker>/booking,
//      and endpoints.turnstileSiteKey to the Turnstile site key. Rebuild.
// Routes: POST /t (count an event), GET /t/export.json and /t/export.csv (counts per business or route per month), POST /booking.
const EVENTS = new Set(['page_view', 'whatsapp_click', 'call_click', 'website_click', 'booking_request', 'add_to_my_day', 'share_click', 'route_view', 'route_loaded_to_my_day', 'route_opened_in_maps', 'route_shared', 'route_stop_click', 'route_stop_kept', 'route_stop_removed', 'route_stop_added', 'day_opened_in_maps', 'stop_pair_kept']);

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const origin = req.headers.get('origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim());
    const cors = { 'access-control-allow-origin': allowed.includes(origin) ? origin : allowed[0] || '*', 'access-control-allow-headers': 'content-type', vary: 'origin' };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });

    if (url.pathname === '/t' && req.method === 'POST') {
      // One record, or a list of up to 60 (My Day sends its route and stop-pair counts together).
      let body; try { body = JSON.parse(await req.text()); } catch { return new Response('bad', { status: 400, headers: cors }); }
      const list = (Array.isArray(body) ? body : [body]).slice(0, 60);
      const date = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Johannesburg' });
      const good = list.filter((r) => r && EVENTS.has(r.event) && /^[a-z0-9-]{1,80}$/.test(r.slug || '') && /^[a-z0-9-]{1,40}$/.test(r.site || ''));
      if (!good.length) return new Response('bad', { status: 400, headers: cors });
      const sql = 'INSERT INTO counts (site, slug, event, method, route, day, n) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1) ON CONFLICT (site, slug, event, method, route, day) DO UPDATE SET n = n + 1';
      await env.DB.batch(good.map((r) => env.DB.prepare(sql).bind(r.site, r.slug, r.event, String(r.method || '').replace(/[^a-z]/g, '').slice(0, 20), /^[a-z0-9-]{1,80}$/.test(r.route || '') ? r.route : '', date)));
      return new Response(null, { status: 204, headers: cors });
    }

    if (url.pathname === '/t/export.json' || url.pathname === '/t/export.csv') {
      const site = url.searchParams.get('site') || '';
      const { results } = await env.DB.prepare("SELECT substr(day, 1, 7) AS month, slug, event, method, route, SUM(n) AS n FROM counts WHERE (?1 = '' OR site = ?1) GROUP BY month, slug, event, method, route ORDER BY month, slug").bind(site).all();
      if (url.pathname.endsWith('.json')) return Response.json(results.map((x) => [x.month, x.slug, x.event, x.method, x.route, x.n]), { headers: cors });
      const csv = ['month,slug,event,method,route,count', ...results.map((x) => [x.month, x.slug, x.event, x.method, x.route, x.n].join(','))].join('\n');
      return new Response(csv, { headers: { ...cors, 'content-type': 'text/csv' } });
    }

    if (url.pathname === '/booking' && req.method === 'POST') {
      const b = await req.json().catch(() => ({}));
      const ip = req.headers.get('cf-connecting-ip') || '';
      const check = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: b.turnstile || '', remoteip: ip }) }).then((r) => r.json());
      if (!check.success) return Response.json({ ok: false, error: 'spam check failed' }, { status: 400, headers: cors });
      const to = JSON.parse(env.BUSINESS_EMAILS || '{}')[b.slug];
      if (!to || !/^[^@\s]+@[^@\s]+$/.test(b.email || '')) return Response.json({ ok: false }, { status: 400, headers: cors });
      const send = (toAddr, subject, text) => fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ from: env.FROM_EMAIL, to: toAddr, reply_to: b.email, subject, text }) });
      const text = `${String(b.message || '').slice(0, 600)}\n\nReply to: ${b.email}`;
      await send(to, `Booking request via ${env.SITE_NAME || 'the town site'}`, text);
      await send(b.email, 'Your booking request was sent', `Request sent; the venue will confirm with you.\n\n${text}`);
      return Response.json({ ok: true }, { headers: cors });
    }
    return new Response('Not found', { status: 404, headers: cors });
  },
};
