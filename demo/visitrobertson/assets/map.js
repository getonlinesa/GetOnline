// Map page: every catalogue entry with coordinates (businesses, things-to-do places, route stops and upcoming events)
// as a pin on an OpenStreetMap map (Leaflet, self-hosted in assets/vendor/leaflet). Category chips, search,
// "Open now" (from opening hours, Africa/Johannesburg time) and "Near me" (sorts the list by distance).
(() => {
  const { $, $$, esc, today } = window.MyDay;
  const SITE = window.SITE;
  const CATALOG = window.CATALOG;
  const ROOT = document.body.dataset.root;
  const el = $('#map');
  if (!el) return;

  const GROUPS = [
    ['Eat', 'Eat', '#c2410c'], ['Stay', 'Stay', '#1d4ed8'], ['Shop', 'Shop', '#7e22ce'], ['Do', 'Do', '#15803d'],
    ['Services', 'Services', '#475569'], ['Things', 'Things to do', '#0f766e'], ['Event', 'Events', '#be123c'],
  ];
  const COLOUR = Object.fromEntries(GROUPS.map(([k, , c]) => [k, c]));
  const LABEL = Object.fromEntries(GROUPS.map(([k, l]) => [k, l]));
  const groupOf = (c) => (c.type === 'Event' ? 'Event' : ['Eat', 'Stay', 'Shop', 'Do', 'Services'].includes(c.type) ? c.type : c.type === 'Events' ? 'Do' : 'Things');

  // Open now, in South African time (Monday = 0, as built from the hours in each business file).
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map((p) => [p.type, p.value]));
  const day = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday);
  const now = `${parts.hour}:${parts.minute}`;
  const isOpen = (c) => (c.open ? Boolean((c.open[day] || []).find(([a, b]) => now >= a && now < b)) : null);

  const items = Object.entries(CATALOG)
    .filter(([, c]) => c.lat != null && c.lng != null && (c.type !== 'Event' || c.endDate >= today))
    .map(([id, c]) => ({ id, c, group: groupOf(c), open: isOpen(c) }));
  // One pin per event: a weekly series, or the same event repeated on other dates at the same place, shows its next date only.
  items.sort((a, b) => (a.c.date || '').localeCompare(b.c.date || ''));
  const seen = new Set();
  const list = items.filter((it) => {
    if (it.group !== 'Event') return true;
    const keys = [it.c.url, `${it.c.name}|${it.c.lat},${it.c.lng}`];
    if (keys.some((k) => seen.has(k))) return false;
    keys.forEach((k) => seen.add(k));
    return true;
  });

  let group = new URLSearchParams(location.search).get('cat') || '';
  let openOnly = false;
  let here = null;
  const cats = $('#map-cats');
  cats.innerHTML = `<button type="button" class="chip" data-map-cat="" aria-pressed="true">All</button>${GROUPS.filter(([k]) => list.some((it) => it.group === k)).map(([k, l, c]) => `<button type="button" class="chip" data-map-cat="${k}" aria-pressed="false"><span class="dot" style="background:${c}"></span>${esc(l)}</button>`).join('')}`;

  const detail = (it) => {
    const c = it.c;
    const status = it.open === true ? '<span class="open-yes">Open now</span>' : it.open === false ? '<span class="open-no">Closed now</span>' : '';
    const when = c.type === 'Event' ? `<br>${esc(c.repeat || c.when || '')}` : '';
    const q = encodeURIComponent(`${c.lat},${c.lng}`);
    return `<strong>${esc(c.name)}</strong><br><small>${esc(LABEL[it.group])}${status ? ` · ${status}` : ''}${when}</small>${c.address ? `<br><small>${esc(c.address)}</small>` : ''}
<div class="map-pop-actions">${c.url ? `<a href="${ROOT}${esc(c.url)}">Details</a>` : ''}<a href="https://www.google.com/maps/dir/?api=1&amp;destination=${q}" target="_blank" rel="noopener">Directions</a><button type="button" class="link-btn" data-add="${esc(it.id)}" aria-pressed="false">Add to my day</button></div>`;
  };

  function start() {
    el.innerHTML = '';
    const map = L.map(el, { scrollWheelZoom: false }).setView([SITE.centre?.lat ?? list[0]?.c.lat ?? -33.8, SITE.centre?.lng ?? list[0]?.c.lng ?? 19.9], 14);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
    for (const it of list) {
      it.marker = L.circleMarker([it.c.lat, it.c.lng], { radius: it.c.featured ? 11 : 8, color: '#fff', weight: 2, fillColor: COLOUR[it.group], fillOpacity: 0.95 })
        .bindPopup(() => detail(it), { maxWidth: 260 });
      it.marker.on('popupopen', () => window.MyDay.save(window.MyDay.load())); // updates the popup's Add to my day button
    }
    const layer = L.layerGroup().addTo(map);
    const search = $('#map-search');
    const dist = (it) => (here ? Math.hypot((it.c.lat - here[0]) * 111, (it.c.lng - here[1]) * 93) : 0);

    function apply(fit) {
      const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
      const shown = list.filter((it) => (!group || it.group === group) && (!openOnly || it.open === true)
        && words.every((w) => `${it.c.name} ${it.c.address || ''} ${LABEL[it.group]}`.toLowerCase().includes(w)));
      layer.clearLayers();
      shown.forEach((it) => layer.addLayer(it.marker));
      if (here) shown.sort((a, b) => dist(a) - dist(b));
      else shown.sort((a, b) => (b.c.featured === true) - (a.c.featured === true) || a.c.name.localeCompare(b.c.name));
      $('#map-list').innerHTML = shown.map((it) => `<li><span class="dot" style="background:${COLOUR[it.group]}"></span><button type="button" class="link-btn" data-pin="${esc(it.id)}">${esc(it.c.name)}</button> <small>${esc(LABEL[it.group])}${it.open === true ? ' · Open now' : ''}${here ? ` · ${dist(it).toFixed(1)} km` : ''}</small></li>`).join('');
      $('#map-count').textContent = `${shown.length} ${shown.length === 1 ? 'place' : 'places'}${openOnly ? ' open now' : ''}`;
      $$('[data-map-cat]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mapCat === group));
      $('#map-open').setAttribute('aria-pressed', openOnly);
      if (fit && shown.length) map.fitBounds(L.latLngBounds(shown.map((it) => [it.c.lat, it.c.lng])).pad(0.15), { maxZoom: 16 });
    }
    document.addEventListener('click', (e) => {
      const cat = e.target.closest('[data-map-cat]');
      if (cat) { group = cat.dataset.mapCat; apply(true); }
      if (e.target.closest('#map-open')) { openOnly = !openOnly; apply(false); }
      const pin = e.target.closest('[data-pin]');
      if (pin) {
        const it = list.find((x) => x.id === pin.dataset.pin);
        map.setView([it.c.lat, it.c.lng], 16);
        it.marker.openPopup();
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      const near = e.target.closest('#map-near');
      if (near) {
        if (here) { here = null; near.setAttribute('aria-pressed', 'false'); apply(false); return; }
        if (!navigator.geolocation) { window.MyDay.toast('Your browser cannot share your location.'); return; }
        navigator.geolocation.getCurrentPosition((p) => {
          here = [p.coords.latitude, p.coords.longitude];
          near.setAttribute('aria-pressed', 'true');
          L.circleMarker(here, { radius: 7, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).addTo(map).bindTooltip('You are here');
          apply(false);
        }, () => window.MyDay.toast('Location not available. Check your browser settings.'), { timeout: 10000 });
      }
    });
    search.addEventListener('input', () => apply(false));
    apply(true);
  }
  if (window.L) start();
  else window.addEventListener('load', () => (window.L ? start() : (el.innerHTML = '<p class="map-loading">The map could not load. The list below has every place.</p>')));
})();
