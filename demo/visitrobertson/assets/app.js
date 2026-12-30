// Shared behaviour: My Day storage, counter, add buttons, filters, calendar, event filters and forms.
(() => {
  const SITE = window.SITE;
  const CATALOG = window.CATALOG;
  const ROOT = document.body.dataset.root;
  const KEY = `myday:${SITE.id}`;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Johannesburg' });
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ---------- floating "Add your event" button: steps aside while the event form itself is on screen ----------
  const eventFloat = $('.event-float');
  const eventForm = document.getElementById('submit');
  if (eventFloat && eventForm && 'IntersectionObserver' in window) {
    new IntersectionObserver(([en]) => eventFloat.classList.toggle('away', en.isIntersecting), { rootMargin: '0px 0px -30% 0px' }).observe(eventForm);
  }

  // ---------- cards with an illustration: on phones (no hover) the real photo fades in a second after the card is on screen ----------
  const swaps = $$('.card-swap');
  if (swaps.length && !matchMedia('(hover: hover) and (pointer: fine)').matches && 'IntersectionObserver' in window) {
    const timers = new WeakMap();
    const io = new IntersectionObserver((entries) => entries.forEach((en) => {
      const el = en.target;
      if (en.isIntersecting) {
        timers.set(el, setTimeout(() => { el.classList.add('is-revealed'); io.unobserve(el); }, 1000));
      } else clearTimeout(timers.get(el));
    }), { threshold: 0.6 });
    swaps.forEach((el) => io.observe(el));
  }

  // ---------- storage (works without localStorage too, for this page view) ----------
  let memory = { date: '', stops: [] };
  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      if (saved && Array.isArray(saved.stops)) memory = { date: saved.date || '', stops: saved.stops.filter((s) => s && typeof s.id === 'string') };
      else memory = { date: '', stops: [] };
    } catch { /* storage blocked or damaged: keep the in-memory copy */ }
    return memory;
  }
  function save(plan) {
    memory = plan;
    try { localStorage.setItem(KEY, JSON.stringify(plan)); } catch { /* storage blocked */ }
    refresh();
  }
  // A saved copy of each stop keeps it readable after an event drops out of the catalogue.
  // Stops from nearby town sites (window.NEARBY, built from their catalogues) so a plan shared between towns still opens.
  // Their "base" is the other site's address, so links go there.
  const NEARBY = window.NEARBY || { towns: [], stops: {} };
  const lookup = (id) => (Object.hasOwn(CATALOG, id) ? CATALOG[id] : Object.hasOwn(NEARBY.stops, id) ? NEARBY.stops[id] : null);
  const details = (stop) => lookup(stop.id) || stop.snap || null;
  // On the getonlinesa.co.za/demo/<town>/ previews the towns sit in folders side by side; on their own domains
  // (Cloudflare Pages) they link by domain. Built pages carry both; this picks one.
  const ON_DEMO = /\/demo\/[^/]+\//.test(location.pathname);
  const townBase = (t) => (ON_DEMO && t.folder ? ROOT + t.folder : t.base && !/^https?:/.test(t.base) ? ROOT + t.base : t.base || ROOT);
  const link = (d) => townBase(d) + d.url;
  if (ON_DEMO) {
    $$('a[data-folder-href]').forEach((a) => { a.href = a.dataset.folderHref; });
    $$('img[data-folder-src]').forEach((img) => { img.src = img.dataset.folderSrc; });
  }
  const newStop = (id, time) => {
    const c = lookup(id);
    return { id, time: time ?? c.time ?? '', snap: c };
  };

  function toast(message) {
    const el = $('.toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.remove('show'), 3500);
  }

  function refresh() {
    const ids = new Set(memory.stops.map((s) => s.id));
    $$('[data-count]').forEach((el) => { el.textContent = ids.size; });
    $$('[data-add]').forEach((btn) => {
      const added = ids.has(btn.dataset.add);
      btn.setAttribute('aria-pressed', added);
      // Buttons with their own labels (business pages) keep their icon and use data-on / data-off.
      if (btn.dataset.on) {
        const long = $('[data-label]', btn);
        const short = $('[data-label-short]', btn);
        if (long) long.textContent = added ? btn.dataset.on : btn.dataset.off;
        if (short) short.textContent = added ? btn.dataset.onShort : btn.dataset.offShort;
      } else btn.textContent = added ? '✓ In my day' : 'Add to my day';
    });
    document.dispatchEvent(new CustomEvent('myday:change'));
  }

  // Google Maps directions from the visitor's current location: the last stop is the destination, the rest are
  // waypoints (10 stops at most). dir_action=navigate starts turn-by-turn navigation in the Google Maps app;
  // where navigation isn't available (desktop, no location) Google shows the route instead.
  // Stops without a business page (towns, viewpoints) have coordinates or a map query in the catalogue, so they route too.
  const LIMIT = 10;
  const place = (d) => d.mapQuery || (d.lat != null && d.lng != null ? `${d.lat},${d.lng}` : `${d.name}, ${SITE.town}`);
  function mapsUrl(stops) {
    const used = stops.slice(0, LIMIT).map((s) => place(details(s) || s));
    if (!used.length) return '';
    const params = new URLSearchParams({ api: '1', travelmode: 'driving', dir_action: 'navigate' });
    params.set('destination', used[used.length - 1]);
    if (used.length > 1) params.set('waypoints', used.slice(0, -1).join('|'));
    return `https://www.google.com/maps/dir/?${params}`;
  }

  window.MyDay = { load, save, details, lookup, link, townBase, newStop, toast, esc, today, $, $$, mapsUrl, place, LIMIT, NEARBY };

  document.addEventListener('click', (e) => {
    const add = e.target.closest('[data-add]');
    if (add) {
      const id = add.dataset.add;
      const plan = load();
      const at = plan.stops.findIndex((s) => s.id === id);
      if (at >= 0) {
        const [gone] = plan.stops.splice(at, 1);
        if (gone.route && window.track) window.track('route_stop_removed', { slug: id, route: gone.route });
        toast('Removed from My Day');
      } else if (CATALOG[id]) {
        const fromRoute = plan.stops.filter((s) => s.route).pop();
        if (fromRoute && window.track) window.track('route_stop_added', { slug: id, route: fromRoute.route });
        plan.stops.push(newStop(id));
        if (!plan.date && CATALOG[id].date) plan.date = CATALOG[id].date < today ? today : CATALOG[id].date;
        toast(plan.stops.length > 10 ? 'Added. Note: a Google Maps route takes at most 10 stops.' : `Added to My Day (${plan.stops.length})`);
      }
      save(plan);
    }
    const note = e.target.closest('[data-toast]');
    if (note) toast(note.dataset.toast);
    const photo = e.target.closest('[data-photo]');
    if (photo) {
      const box = $('.lightbox');
      $('img', box).src = photo.dataset.photo;
      $('img', box).alt = $('img', photo).alt;
      box.showModal();
    }
    const plan = e.target.closest('[data-plan]');
    if (plan) $('#plan-select').value = plan.dataset.plan;
  });

  // Keep several open tabs in step.
  window.addEventListener('storage', (e) => { if (e.key === KEY) { load(); refresh(); } });
  window.addEventListener('pageshow', (e) => { if (e.persisted) { load(); refresh(); } });

  // ---------- featured listings end on featured.until (end of that day, SA time) ----------
  // The nightly rebuild also drops them; this check makes it exact even if a rebuild is late.
  const featuredOnly = new Set($$('.grid').filter((g) => $$('.card', g).length && $$('.card', g).every((c) => c.classList.contains('is-featured'))));
  $$('.card[data-featured-until]').forEach((card) => {
    if (card.dataset.featuredUntil >= today) return;
    const grid = card.parentElement;
    if (featuredOnly.has(grid)) { card.remove(); return; }
    card.classList.remove('is-featured');
    $('.badge', card)?.remove();
    const cards = $$(':scope > .card', grid);
    cards.sort((a, b) => (b.classList.contains('is-featured') - a.classList.contains('is-featured')) || (('sample' in a.dataset) - ('sample' in b.dataset)) || (a.dataset.name || '').localeCompare(b.dataset.name || ''));
    cards.forEach((c) => grid.appendChild(c));
  });

  // ---------- town picker (header "Towns" button) ----------
  const picker = $('#town-picker');
  if (picker) {
    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-towns]')) { if (picker.showModal) picker.showModal(); else picker.setAttribute('open', ''); }
      if (e.target.closest('[data-close-towns]') || e.target === picker) { if (picker.close) picker.close(); else picker.removeAttribute('open'); }
    });
  }

  // ---------- menu ----------
  const menuButton = $('.menu-btn');
  menuButton.addEventListener('click', () => {
    const open = menuButton.getAttribute('aria-expanded') !== 'true';
    menuButton.setAttribute('aria-expanded', open);
  });

  // ---------- hide past events (the page may be older than today) ----------
  $$('[data-end]').forEach((el) => { if (el.dataset.end < today) el.remove(); });
  $$('.month').forEach((m) => { if (!$('.event', m)) m.remove(); });
  $$('[data-limit]').forEach((list) => {
    $$('.event', list).slice(Number(list.dataset.limit)).forEach((el) => el.remove());
    if (!$('.event', list)) list.nextElementSibling.hidden = false;
  });
  $$('.featured-event').slice(1).forEach((el) => el.remove());

  // ---------- directory search and filters ----------
  const search = $('#search');
  if (search) {
    const params = new URLSearchParams(location.search);
    let category = $(`[data-filter="${CSS.escape(params.get('cat') || 'All')}"]`) ? params.get('cat') || 'All' : 'All';
    search.value = params.get('q') || '';
    const apply = () => {
      const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
      let shown = 0;
      $$('#listings .card').forEach((card) => {
        const ok = (category === 'All' || card.dataset.cat === category || (category === 'Pets' && card.dataset.pets === '1')) && words.every((w) => card.dataset.search.includes(w));
        card.hidden = !ok;
        if (ok) shown++;
      });
      $$('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.filter === category));
      $('#no-results').hidden = shown > 0;
      $('.result-count').textContent = `${shown} ${shown === 1 ? 'listing' : 'listings'}`;
      const next = new URLSearchParams();
      if (category !== 'All') next.set('cat', category);
      if (search.value) next.set('q', search.value);
      history.replaceState(null, '', next.size ? `?${next}` : location.pathname);
    };
    $$('[data-filter]').forEach((b) => b.addEventListener('click', () => { category = b.dataset.filter; apply(); }));
    search.addEventListener('input', apply);
    apply();
  }

  // ---------- events: calendar, week strip and filters ----------
  // Filters combine: source (local/imported), type of event, Free, This weekend, and one picked day.
  // type, free, weekend and day are kept in the address (?type=food&free=1) so a filtered list can be shared.
  const calendar = $('#calendar');
  if (calendar) {
    const events = Object.values(CATALOG).filter((c) => c.type === 'Event' && c.endDate >= today);
    const params = new URLSearchParams(location.search);
    let source = 'all';
    let type = $(`[data-type-filter="${CSS.escape(params.get('type') || '')}"]`) ? params.get('type') || '' : '';
    let free = params.get('free') === '1';
    let weekend = params.get('weekend') === '1';
    let day = /^\d{4}-\d{2}-\d{2}$/.test(params.get('day') || '') && params.get('day') >= today ? params.get('day') : '';
    let month = (day || today).slice(0, 7);
    const addDays = (date, n) => { const x = new Date(`${date}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
    // This weekend: Friday to Sunday of this week (from today if it is already the weekend).
    const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
    const wkStart = dow === 0 ? today : dow >= 5 ? today : addDays(today, 5 - dow);
    const wkEnd = dow === 0 ? today : addDays(today, (7 - dow) % 7);
    const overlaps = (c, from, to) => c.date <= to && c.endDate >= from;
    const matches = (c) => (source === 'all' || (source === 'imported') === Boolean(c.source))
      && (!type || c.cat === type) && (!free || c.free) && (!weekend || overlaps(c, wkStart, wkEnd));
    const on = (date) => events.filter((c) => matches(c) && c.date <= date && c.endDate >= date);
    const shiftMonth = (value, by) => {
      const d = new Date(`${value}-01T00:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() + by);
      return d.toISOString().slice(0, 7);
    };
    const last = events.reduce((m, c) => (c.endDate.slice(0, 7) > m ? c.endDate.slice(0, 7) : m), month);
    const week = $('#week');

    function drawWeek() {
      if (!week) return;
      let html = '';
      for (let i = 0; i < 7; i++) {
        const date = addDays(today, i);
        const x = new Date(`${date}T00:00:00Z`);
        const n = on(date).length;
        const label = i === 0 ? 'Today' : x.toLocaleDateString('en-ZA', { weekday: 'short', timeZone: 'UTC' });
        html += `<button type="button" class="wk${date === day ? ' is-picked' : ''}${n ? ' has-event' : ''}" data-day="${date}" aria-pressed="${date === day}" aria-label="${esc(x.toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }))}: ${n} event(s)"><small>${label}</small><strong>${x.getUTCDate()}</strong><i>${n || ''}</i></button>`;
      }
      week.innerHTML = html;
      week.hidden = false;
    }
    function draw() {
      const first = new Date(`${month}-01T00:00:00Z`);
      const title = first.toLocaleDateString('en-ZA', { month: 'long', year: 'numeric', timeZone: 'UTC' });
      const lead = (first.getUTCDay() + 6) % 7;
      const length = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
      let cells = '<span></span>'.repeat(lead);
      for (let n = 1; n <= length; n++) {
        const date = `${month}-${String(n).padStart(2, '0')}`;
        const found = on(date);
        const cls = `${date === today ? ' is-today' : ''}${date === day ? ' is-picked' : ''}`;
        cells += found.length
          ? `<button type="button" class="has-event${cls}" data-day="${date}" aria-pressed="${date === day}" aria-label="${n} ${title}: ${found.length} event(s)">${n}<i></i></button>`
          : `<span class="${cls.trim()}">${n}</span>`;
      }
      calendar.innerHTML = `<div class="cal-head"><button type="button" data-move="-1" aria-label="Previous month"${month <= today.slice(0, 7) ? ' disabled' : ''}>‹</button><strong>${title}</strong><button type="button" data-move="1" aria-label="Next month"${month >= last ? ' disabled' : ''}>›</button></div>
<div class="cal-grid">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => `<b>${d}</b>`).join('')}${cells}</div>`;
      drawWeek();
    }
    function filter() {
      let shown = 0;
      $$('.month .event').forEach((el) => {
        const c = CATALOG[$('[data-add]', el).dataset.add];
        const ok = c && matches(c) && (!day || (c.date <= day && c.endDate >= day));
        el.hidden = !ok;
        if (ok) shown++;
      });
      $$('.month').forEach((m) => { m.hidden = !$('.event:not([hidden])', m); });
      $('#no-events').hidden = shown > 0;
      const count = $('.result-count');
      if (count) count.textContent = `${shown} ${shown === 1 ? 'event' : 'events'}${weekend ? ' this weekend' : ''}`;
      const note = $('.day-filter');
      note.hidden = !day;
      if (day) note.innerHTML = `Showing ${esc(new Date(`${day}T00:00:00Z`).toLocaleDateString('en-ZA', { dateStyle: 'long', timeZone: 'UTC' }))}. <button type="button" class="link-btn" data-day="">Show all dates</button>`;
      $$('[data-type-filter]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.typeFilter === type));
      $$('[data-toggle]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.toggle === 'free' ? free : weekend));
      const next = new URLSearchParams();
      if (type) next.set('type', type);
      if (free) next.set('free', '1');
      if (weekend) next.set('weekend', '1');
      if (day) next.set('day', day);
      history.replaceState(null, '', next.size ? `?${next}${location.hash}` : location.pathname + location.hash);
    }
    document.addEventListener('click', (e) => {
      const move = e.target.closest('[data-move]');
      const pick = e.target.closest('[data-day]');
      const src = e.target.closest('[data-source-filter]');
      const kind = e.target.closest('[data-type-filter]');
      const toggle = e.target.closest('[data-toggle]');
      const clear = e.target.closest('[data-clear-filters]');
      if (move) month = shiftMonth(month, Number(move.dataset.move));
      if (pick) {
        day = pick.dataset.day === day ? '' : pick.dataset.day;
        if (day) { month = day.slice(0, 7); weekend = false; }
      }
      if (src) {
        source = src.dataset.sourceFilter;
        $$('[data-source-filter]').forEach((b) => b.setAttribute('aria-pressed', b === src));
      }
      if (kind) type = kind.dataset.typeFilter;
      if (toggle?.dataset.toggle === 'free') free = !free;
      if (toggle?.dataset.toggle === 'weekend') { weekend = !weekend; if (weekend) day = ''; }
      if (clear) {
        source = 'all'; type = ''; free = false; weekend = false; day = '';
        $$('[data-source-filter]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.sourceFilter === 'all'));
      }
      if (move || pick || src || kind || toggle || clear) { draw(); filter(); }
    });
    calendar.hidden = false;
    draw();
    filter();
  }

  // ---------- app: offline copy and "Add to home screen" ----------
  // sw.js sits at the site root, so it covers every page of this town site (and nothing else on the domain).
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register(`${ROOT}sw.js`, { scope: ROOT }).catch(() => {});
  const install = $('[data-install]');
  if (install) {
    const standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
    const LATER = 'install-later';
    const snoozed = () => { try { return Number(localStorage.getItem(LATER) || 0) > Date.now(); } catch { return false; } };
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const android = /android/i.test(navigator.userAgent);
    let prompt = null;
    const help = (text) => { const p = $('.install-help', install); p.textContent = text; p.hidden = false; };
    // Chrome, Edge and Samsung Internet offer their own install prompt; Safari on iPhone and iPad needs the Share menu.
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; });
    window.addEventListener('appinstalled', () => { install.hidden = true; prompt = null; toast(`${SITE.siteName} is on your home screen`); });
    if (!standalone && !snoozed()) install.hidden = false;
    $('[data-install-go]', install).addEventListener('click', async () => {
      if (prompt) {
        prompt.prompt();
        const { outcome } = await prompt.userChoice.catch(() => ({}));
        prompt = null;
        if (outcome === 'accepted') install.hidden = true;
        return;
      }
      if (ios) help('On iPhone or iPad: tap the Share button (the square with an arrow), then "Add to Home Screen". In Chrome on iPhone, the Share button is in the address bar.');
      else if (android) help('Open your browser menu (the three dots) and tap "Add to home screen" or "Install app".');
      else help('Look for the install icon at the right of the address bar, or open your browser menu and choose "Install" or "Add to home screen". On a phone it works best.');
    });
    $('[data-install-later]', install).addEventListener('click', () => {
      try { localStorage.setItem(LATER, String(Date.now() + 30 * 86400000)); } catch { /* storage blocked */ }
      install.hidden = true;
    });
  }

  // ---------- picture uploads (List your business free) ----------
  // The logo and photos are shrunk in the browser and sent with the listing to /api/listing-submit.
  const UP_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  const UP_MAX_RAW = 15 * 1024 * 1024;
  const UP_MAX_PHOTOS = 6;
  function pickedFiles(form) {
    const logo = $('[data-upload="logo"]', form)?.files?.[0] || null;
    const photos = [...($('[data-upload="photos"]', form)?.files || [])];
    return { logo, photos };
  }
  function checkFiles(form) {
    const { logo, photos } = pickedFiles(form);
    const all = [...(logo ? [logo] : []), ...photos];
    if (photos.length > UP_MAX_PHOTOS) return `Please choose at most ${UP_MAX_PHOTOS} photos.`;
    for (const f of all) {
      if (f.type && !UP_TYPES.includes(f.type)) return `${f.name} is not a JPEG, PNG or WebP picture.`;
      if (f.size > UP_MAX_RAW) return `${f.name} is larger than 15 MB.`;
    }
    return '';
  }
  // Shrink a photo to 1600 px on its longest side (logos to 1000 px, PNG kept for see-through backgrounds).
  async function shrink(file, isLogo) {
    try {
      const max = isLogo ? 1000 : 1600;
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
      if (k === 1 && file.size < 1.5 * 1024 * 1024) return file;
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const png = isLogo && file.type === 'image/png';
      const blob = await new Promise((ok) => c.toBlob(ok, png ? 'image/png' : 'image/jpeg', 0.85));
      if (!blob) return file;
      return new File([blob], file.name.replace(/\.[^.]+$/, '') + (png ? '.png' : '.jpg'), { type: blob.type });
    } catch { return file; }
  }
  $$('[data-uploads]').forEach((box) => {
    const form = box.closest('form');
    const list = $('[data-upload-list]', box);
    const show = () => {
      const { logo, photos } = pickedFiles(form);
      const items = [...(logo ? [['Logo', logo]] : []), ...photos.map((f, i) => [`Photo ${i + 1}`, f])];
      list.innerHTML = items.map(([label, f]) => `<li><img alt="" src="${URL.createObjectURL(f)}" width="64" height="48"><span>${esc(label)}: ${esc(f.name)}</span></li>`).join('');
      $('.form-status', form).textContent = checkFiles(form);
    };
    $$('[data-upload]', box).forEach((inp) => inp.addEventListener('change', show));
  });
  async function addPictures(form, body, status) {
    const { logo, photos } = pickedFiles(form);
    if (!logo && !photos.length) return;
    status.textContent = `Preparing ${photos.length + (logo ? 1 : 0)} pictures…`;
    if (logo) body.append('logo', await shrink(logo, true));
    for (const f of photos) body.append('photos', await shrink(f, false));
  }
  const saTime = () => new Date().toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg', dateStyle: 'medium', timeStyle: 'short' });
  // The free listing form posts to /api/listing-submit (functions/api/listing-submit.js), which stores the pictures
  // and passes everything to the Get Online SA Google Form. The visitor only sees a thank-you message.
  // Returns true when handled; false when the site has no such endpoint (e.g. a static copy), so WhatsApp takes over.
  async function submitListing(form, status) {
    const body = new FormData();
    for (const [k, v] of new FormData(form)) if (typeof v === 'string') body.append(k, v);
    body.set('Town', SITE.town);
    if (body.get('Terms accepted') === 'Yes') body.set('Terms accepted', `Yes, ${saTime()} (SA time)`);
    await addPictures(form, body, status);
    status.textContent = 'Sending your listing…';
    const btn = $('button:not([type]), button[type="submit"]', form);
    if (btn) btn.disabled = true;
    try {
      const res = await fetch(`${ROOT}api/listing-submit`, { method: 'POST', body, headers: { accept: 'application/json' } });
      if (res.status === 404 || res.status === 405) return false;
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !out.ok) {
        status.textContent = out.error || 'Your listing did not send. Please try again in a minute.';
        return true;
      }
      const name = body.get('Business name') || 'your business';
      const done = document.createElement('div');
      done.className = 'form-done';
      done.setAttribute('role', 'status');
      done.tabIndex = -1;
      done.innerHTML = `<h3>Thank you!</h3><p>We have received the details for ${esc(name)}. We check every listing, usually within two working days, and may WhatsApp you a question. We will send you the link once your page is live.</p>`;
      form.replaceWith(done);
      done.focus();
      if (window.track) window.track('listing_submitted', {});
      return true;
    } catch {
      status.textContent = 'Your listing did not send. Please check your connection and try again.';
      return true;
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // ---------- free listing: page questions that change with the category ----------
  const OFFER_LABELS = {
    Eat: ['Signature dishes or menu items. One per line, with a price if you like', 'e.g. Karoo lamb pie - slow-cooked, with salad - R145'],
    Stay: ['Rooms or units. One per line, with a price if you like', 'e.g. Garden suite - sleeps 2, private stoep - from R950 per night'],
    Shop: ['Products you sell. One per line, with a price if you like', 'e.g. Local olive oil - 500 ml - R120'],
    Do: ['Experiences or tours. One per line, with a price if you like', 'e.g. Cellar tour and tasting - 1 hour - R150 per person'],
    Services: ['Services you offer. One per line, with a price if you like', 'e.g. Geyser repairs - same-day call-outs'],
    Events: ['Upcoming events. One per line, with the date', 'e.g. 14 Feb - Jazz evening - R250'],
  };
  $$('form[data-form="listing"]').forEach((form) => {
    const extras = $('[data-page-extras]', form);
    if (!extras) return;
    const cat = $('select[name="Category"]', form);
    const booking = $('select[name="Booking"]', form);
    const linkBox = $('[data-booking-link]', form);
    const show = (el, on) => { el.hidden = !on; $$('input, select, textarea', el).forEach((f) => { f.disabled = !on; }); };
    const sync = () => {
      const c = cat ? cat.value : '';
      $$('[data-for]', form).forEach((el) => show(el, el.dataset.for === c));
      const [label, hint] = OFFER_LABELS[c] || ['What do you offer? One per line, with a price if you like', 'e.g. Item name - short note - R120'];
      $('[data-offer-label]', form).textContent = label;
      $('[data-offer-text]', form).placeholder = hint;
      if (linkBox) show(linkBox, Boolean(booking) && booking.value === 'Online booking link');
    };
    if (cat) cat.addEventListener('change', sync);
    if (booking) booking.addEventListener('change', sync);
    sync();
  });

  // ---------- forms ----------
  // With contact.formEndpoint set, forms are posted there. Without it, the details open in WhatsApp.
  $$('form[data-form]').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const status = $('.form-status', form);
      const data = new FormData(form);
      data.set('Subject', `${form.dataset.subject}: ${SITE.siteName}`);
      let upNote = '';
      if ($('[data-uploads]', form)) {
        const err = checkFiles(form);
        if (err) { status.textContent = err; return; }
        if (await submitListing(form, status)) return;
        // No sign-up endpoint here: fall back to WhatsApp, with the pictures to follow.
        if (pickedFiles(form).logo || pickedFiles(form).photos.length) upNote = 'Please send your logo and photos on WhatsApp after your message. ';
        data.set('Logo and photos', 'I will send them on WhatsApp');
        data.delete('logo'); data.delete('photos'); data.delete('website_url');
      }
      // The terms box is required (the browser will not send the form unticked); record when it was accepted.
      if (data.get('Terms accepted') === 'Yes') data.set('Terms accepted', `Yes, ${new Date().toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg', dateStyle: 'medium', timeStyle: 'short' })} (SA time)`);
      if (SITE.formEndpoint) {
        status.textContent = 'Sending…';
        try {
          const res = await fetch(SITE.formEndpoint, { method: 'POST', body: data, headers: { accept: 'application/json' } });
          if (!res.ok) throw new Error(res.status);
          form.reset();
          status.textContent = 'Thank you. We have received it.';
        } catch {
          status.textContent = 'That did not send. Please try again, or contact us on WhatsApp.';
        }
        return;
      }
      const lines = [...data].filter(([k, v]) => k !== 'Subject' && v && typeof v === 'string').map(([k, v]) => `${k}: ${v}`);
      const url = `https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent([data.get('Subject'), ...lines].join('\n'))}`;
      status.innerHTML = `${esc(upNote)}Almost done: <a href="${esc(url)}" target="_blank" rel="noopener">open WhatsApp</a> and press send. Nothing is sent until you do.`;
      window.open(url, '_blank', 'noopener');
    });
  });

  load();
  refresh();
})();
