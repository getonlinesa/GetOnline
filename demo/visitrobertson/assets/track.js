// Anonymous, POPIA-friendly event counts per business. No names, numbers, cookies or IP addresses are stored here.
//
//   track('whatsapp_click', { slug: 'sample-business-rose-cottage' })
//   track('booking_request', { slug, method: 'whatsapp' | 'email' | 'external' })
//
// Events: page_view, whatsapp_click, call_click, website_click, booking_request, add_to_my_day, share_click,
// and for routes: route_view, route_loaded_to_my_day, route_opened_in_maps, route_shared (slug = route slug)
// and route_stop_click (slug = business slug, route = route slug).
// Every button goes through this one function, so the backend can change without touching the buttons:
//   - SITE.endpoints.track set: each event is sent with navigator.sendBeacon to that URL (e.g. the Cloudflare Worker in tools/worker/).
//   - Not set (the preview): events are counted in this browser (localStorage "track:<site id>") and logged to the console.
//     The stats page (/stats/) reads those counts and exports a CSV in the same shape as the live export.
(() => {
  const SITE = window.SITE || {};
  const KEY = `track:${SITE.id || 'site'}`;
  const EVENTS = ['page_view', 'whatsapp_click', 'call_click', 'website_click', 'booking_request', 'add_to_my_day', 'share_click', 'route_view', 'route_loaded_to_my_day', 'route_opened_in_maps', 'route_shared', 'route_stop_click'];
  const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Johannesburg' });

  function track(event, { slug = '', method = '', route = '' } = {}) {
    if (!EVENTS.includes(event) || !/^[a-z0-9-]+$/.test(slug) || !/^[a-z0-9-]*$/.test(route)) return;
    const record = { site: SITE.id, slug, event, date: today(), method: String(method || '').slice(0, 20), route };
    const endpoint = SITE.endpoints && SITE.endpoints.track;
    if (endpoint) {
      const body = JSON.stringify(record);
      if (!(navigator.sendBeacon && navigator.sendBeacon(endpoint, new Blob([body], { type: 'text/plain' })))) {
        fetch(endpoint, { method: 'POST', body, keepalive: true, headers: { 'content-type': 'text/plain' } }).catch(() => {});
      }
      return;
    }
    // Preview: count locally, keyed by month, slug, event, method and route.
    try {
      const counts = JSON.parse(localStorage.getItem(KEY) || '{}');
      const k = [record.date.slice(0, 7), slug, event, record.method, route].join('|');
      counts[k] = (counts[k] || 0) + 1;
      localStorage.setItem(KEY, JSON.stringify(counts));
    } catch { /* storage blocked */ }
    console.info('[track]', record);
  }

  window.track = track;
})();
