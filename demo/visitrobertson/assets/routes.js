// Routes: load a ready-made day into the My Day planner, share a route, and the route tracking events.
// Uses the one planner in app.js (window.MyDay, localStorage "myday:<site id>"). There is no second planner.
(() => {
  const { load, save, newStop, toast, esc, today, $, $$, mapsUrl } = window.MyDay;
  const ROUTES = window.ROUTES || {};
  const CATALOG = window.CATALOG;
  const ROOT = document.body.dataset.root;
  const track = window.track || (() => {});
  const onPlanner = Boolean($('#stops'));

  // Featured stops end on their "until" date (end of that day, SA time), even if the weekly rebuild is late.
  const live = (slug) => (ROUTES[slug]?.stops || []).filter((s) => (!s.until || s.until >= today) && CATALOG[s.id]);

  $$('[data-route-count]').forEach((el) => {
    const n = live(el.dataset.routeCount).length;
    el.textContent = `${n} ${n === 1 ? 'stop' : 'stops'}`;
  });
  $$('.rt-stop[data-featured-until]').forEach((li) => {
    if (li.dataset.featuredUntil >= today) return;
    $$(`[data-pin="${CSS.escape(li.dataset.stop)}"]`).forEach((pin) => pin.remove());
    li.remove();
  });
  $$('.rt-stop .rt-num').forEach((n, i) => { n.textContent = i + 1; });
  $$('[data-route-maps]').forEach((a) => {
    const stops = live(a.dataset.routeMaps);
    if (stops.length) a.href = mapsUrl(stops);
  });

  // ---------- "Replace my day or add to it?" ----------
  let dialog;
  function ask(count) {
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'rt-dialog';
      dialog.setAttribute('aria-labelledby', 'rt-ask-title');
      document.body.appendChild(dialog);
    }
    dialog.innerHTML = `<h2 id="rt-ask-title">Replace my day or add to it?</h2>
<p>You already have ${count} ${count === 1 ? 'stop' : 'stops'} in My Day.</p>
<div class="rt-dialog-actions"><button type="button" class="btn btn-gold" value="replace">Replace my day</button><button type="button" class="btn btn-add" value="add">Add to my day</button><button type="button" class="btn btn-line" value="">Cancel</button></div>`;
    return new Promise((resolve) => {
      const done = (v) => { dialog.close(); resolve(v); };
      $$('button', dialog).forEach((b) => b.addEventListener('click', () => done(b.value)));
      dialog.addEventListener('cancel', () => resolve(''), { once: true });
      dialog.showModal();
      $('button', dialog).focus();
    });
  }

  async function loadRoute(slug) {
    const route = ROUTES[slug];
    const incoming = live(slug).map((s) => ({ ...newStop(s.id, s.time), route: slug }));
    if (!route || !incoming.length) return false;
    const plan = load();
    const same = plan.stops.map((s) => s.id).join() === incoming.map((s) => s.id).join();
    let how = 'new';
    if (plan.stops.length && !same) {
      how = await ask(plan.stops.length);
      if (!how) return false;
    }
    if (how === 'add') {
      const have = new Set(plan.stops.map((s) => s.id));
      plan.stops.push(...incoming.filter((s) => !have.has(s.id)));
    } else plan.stops = incoming;
    save(plan);
    track('route_loaded_to_my_day', { slug, method: same ? 'same' : how });
    const total = plan.stops.length;
    toast(total > 10 ? `Loaded. You now have ${total} stops; a Google Maps route takes at most 10.` : `${route.title} is in My Day (${total} ${total === 1 ? 'stop' : 'stops'})`);
    return true;
  }

  document.addEventListener('click', async (e) => {
    const flip = e.target.closest('[data-flip]');
    if (flip) { flip.setAttribute('aria-pressed', String(flip.getAttribute('aria-pressed') !== 'true')); return; }
    const loadBtn = e.target.closest('[data-route-load]');
    if (loadBtn) {
      if (loadBtn.dataset.loaded && !onPlanner) { location.href = `${ROOT}my-day/`; return; }
      if (await loadRoute(loadBtn.dataset.routeLoad)) {
        if (onPlanner) { $('#stops').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
        loadBtn.dataset.loaded = '1';
        loadBtn.textContent = '✓ Loaded: open My Day';
      }
      return;
    }
    const book = e.target.closest('[data-route-book]');
    if (book) {
      if (await loadRoute(book.dataset.routeBook)) location.href = `${ROOT}my-day/#book`;
      return;
    }
    const maps = e.target.closest('[data-route-maps]');
    if (maps) track('route_opened_in_maps', { slug: maps.dataset.routeMaps });
    const stop = e.target.closest('[data-route-stop]');
    if (stop) track('route_stop_click', { slug: stop.dataset.routeStop, route: document.querySelector('[data-route]')?.dataset.route || '' });

    // Share: the phone's share sheet where there is one, otherwise WhatsApp, Facebook or copy link.
    const share = e.target.closest('[data-route-share]');
    if (share) {
      const main = $('[data-route]');
      const url = main.dataset.canonical;
      const slug = share.dataset.routeShare;
      if (navigator.share) {
        try { await navigator.share({ title: main.dataset.title, text: main.dataset.title, url }); track('route_shared', { slug, method: 'native' }); return; } catch (err) { if (err && err.name === 'AbortError') return; }
      }
      $('#share-dialog').showModal();
    }
    const via = e.target.closest('#share-dialog [data-share-via]');
    if (via) track('route_shared', { slug: $('[data-route]').dataset.route, method: via.dataset.shareVia });
    if (e.target.closest('[data-copy-route]')) {
      const url = $('[data-route]').dataset.canonical;
      try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { prompt('Copy this link:', url); }
      track('route_shared', { slug: $('[data-route]').dataset.route, method: 'copy' });
    }
  });

  const page = $('[data-route]');
  if (page) track('route_view', { slug: page.dataset.route });

  // Arriving at My Day from "Book my whole day": show the booking panel.
  if (onPlanner && location.hash === '#book') requestAnimationFrame(() => $('#book')?.scrollIntoView({ block: 'start' }));
})();
