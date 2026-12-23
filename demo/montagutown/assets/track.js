// Anonymous, POPIA-friendly event counts per business. No names, numbers, cookies or IP addresses are stored here.
//
//   track('whatsapp_click', { slug: 'sample-business-rose-cottage' })
//   track('booking_request', { slug, method: 'whatsapp' | 'email' | 'external' })
//
// Events: page_view, whatsapp_click, call_click, website_click, booking_request, add_to_my_day, share_click,
// and for routes: route_view, route_loaded_to_my_day, route_opened_in_maps, route_shared (slug = route slug)
// and route_stop_click (slug = business slug, route = route slug).
// My Day, so routes can be tuned (stop = any My Day stop id, route = the route the stop came from):
//   route_stop_kept     (slug = stop, route = route)   a stop from a loaded route was still in the day when the visitor used it
//                                                      (method: maps, whatsapp, link or print)
//   route_stop_removed  (slug = stop, route = route)   a stop from a loaded route was taken out
//   route_stop_added    (slug = stop, route = route)   the visitor added a stop of their own to a day built from a route
//   day_opened_in_maps  (slug = route, or "own-day")    the day was opened in Google Maps
//   stop_pair_kept      (slug = stop A, route = stop B, A before B alphabetically) two stops were in the same day when it was used
//                                                      (method as for route_stop_kept), so popular combinations show up
// Every button goes through this one function, so the backend can change without touching the buttons:
//   - SITE.endpoints.track set: each event is sent with navigator.sendBeacon to that URL (e.g. the Cloudflare Worker in tools/worker/).
//   - Not set (the preview): events are counted in this browser (localStorage "track:<site id>") and logged to the console.
//     The stats page (/stats/) reads those counts and exports a CSV in the same shape as the live export.
(() => {
  const SITE = window.SITE || {};
  const KEY = `track:${SITE.id || 'site'}`;
  const EVENTS = ['page_view', 'whatsapp_click', 'call_click', 'website_click', 'booking_request', 'add_to_my_day', 'share_click', 'route_view', 'route_loaded_to_my_day', 'route_opened_in_maps', 'route_shared', 'route_stop_click', 'route_stop_kept', 'route_stop_removed', 'route_stop_added', 'day_opened_in_maps', 'stop_pair_kept'];
  const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Johannesburg' });

  function record(event, { slug = '', method = '', route = '' } = {}) {
    if (!EVENTS.includes(event) || !/^[a-z0-9-]+$/.test(slug) || !/^[a-z0-9-]*$/.test(route)) return null;
    return { site: SITE.id, slug, event, date: today(), method: String(method || '').slice(0, 20), route };
  }

  // Sends one or more records: one request to the endpoint, or counted in this browser in the preview.
  function send(records) {
    if (!records.length) return;
    const endpoint = SITE.endpoints && SITE.endpoints.track;
    if (endpoint) {
      const body = JSON.stringify(records.length === 1 ? records[0] : records);
      if (!(navigator.sendBeacon && navigator.sendBeacon(endpoint, new Blob([body], { type: 'text/plain' })))) {
        fetch(endpoint, { method: 'POST', body, keepalive: true, headers: { 'content-type': 'text/plain' } }).catch(() => {});
      }
      return;
    }
    // Preview: count locally, keyed by month, slug, event, method and route.
    try {
      const counts = JSON.parse(localStorage.getItem(KEY) || '{}');
      for (const r of records) {
        const k = [r.date.slice(0, 7), r.slug, r.event, r.method, r.route].join('|');
        counts[k] = (counts[k] || 0) + 1;
      }
      localStorage.setItem(KEY, JSON.stringify(counts));
    } catch { /* storage blocked */ }
    records.forEach((r) => console.info('[track]', r));
  }

  function track(event, fields) {
    const r = record(event, fields);
    if (r) send([r]);
  }
  // track.many([[event, fields], ...]) sends a batch (at most 60) in one request.
  track.many = (list) => send(list.slice(0, 60).map(([event, fields]) => record(event, fields)).filter(Boolean));

  window.track = track;
})();
