// The My Day planner page.
(() => {
  const { load, save, details, newStop, toast, esc, today, $, $$ } = window.MyDay;
  const SITE = window.SITE;
  const CATALOG = window.CATALOG;
  const ROOT = document.body.dataset.root;
  const LIMIT = 10;
  const list = $('#stops');

  const absolute = (path) => new URL(ROOT + path, location.href).href;
  const place = (d) => d.mapQuery || (d.lat != null && d.lng != null ? `${d.lat},${d.lng}` : `${d.name}, ${SITE.town}`);
  const longDate = (v) => (v ? new Date(`${v}T00:00:00Z`).toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '');
  const current = () => load().stops.filter(details);

  // Google Maps directions: first stop is the start, last is the destination, the rest are waypoints.
  function mapsUrl(stops) {
    const used = stops.slice(0, LIMIT).map((s) => place(details(s)));
    if (!used.length) return '';
    const params = new URLSearchParams({ api: '1' });
    if (used.length > 1) params.set('origin', used[0]);
    params.set('destination', used[used.length - 1]);
    if (used.length > 2) params.set('waypoints', used.slice(1, -1).join('|'));
    return `https://www.google.com/maps/dir/?${params}`;
  }

  // A link that rebuilds this itinerary on another device. Data after # is not sent to the server.
  function planUrl() {
    const plan = load();
    const stops = current().filter((s) => CATALOG[s.id]).map((s) => (s.time ? `${s.id}@${s.time.replace(':', '')}` : s.id));
    return `${location.origin}${location.pathname}#plan=${plan.date}~${stops.join(',')}`;
  }

  function shareText() {
    const plan = load();
    const stops = current();
    const lines = stops.map((s, i) => `${i + 1}. ${s.time ? s.time + ' ' : ''}${details(s).name}`);
    return [`My day in ${SITE.town}${plan.date ? `, ${longDate(plan.date)}` : ''}`, ...lines, '', `Route: ${mapsUrl(stops)}`, `Itinerary: ${planUrl()}`].join('\n');
  }

  function warnings(plan, stops) {
    const out = [];
    if (stops.length > LIMIT) out.push(`You have ${stops.length} stops. A Google Maps route takes at most ${LIMIT}, so only the first ${LIMIT} are included. Remove or reorder stops.`);
    for (const s of stops) {
      const d = details(s);
      if (d.type !== 'Event') continue;
      if ((d.endDate || d.date) < today) out.push(`"${d.name}" has already taken place.`);
      else if (plan.date && (plan.date < d.date || plan.date > (d.endDate || d.date))) out.push(`"${d.name}" is on ${longDate(d.date)}, not on your chosen date.`);
    }
    const timed = stops.map((s) => s.time).filter(Boolean);
    if (timed.some((t, i) => i && t < timed[i - 1])) out.push('Some times are out of order. Drag stops into the order you will visit them.');
    return out;
  }

  function render() {
    const plan = load();
    const stops = current();
    list.innerHTML = stops.map((s, i) => {
      const d = details(s);
      const name = esc(d.name);
      return `<li class="stop${i >= LIMIT ? ' over' : ''}" data-id="${esc(s.id)}">
<button type="button" class="handle" aria-label="Drag to reorder ${name}. Use the up and down arrow keys.">⠿</button>
<span class="num">${i + 1}</span>
<div class="stop-body"><h2><a href="${esc(ROOT + (CATALOG[s.id] ? d.url : ''))}">${name}</a></h2>
<p class="meta">${esc(d.type)}${d.when ? ` · ${esc(d.when)}` : ''}</p><p class="meta">${esc(d.address)}${d.phone ? ` · ${esc(d.phone)}` : ''}</p>
<div class="stop-tools"><label>Time <input type="time" value="${esc(s.time)}" data-time></label>
<button type="button" data-step="-1" aria-label="Move ${name} up"${i === 0 ? ' disabled' : ''}>↑</button>
<button type="button" data-step="1" aria-label="Move ${name} down"${i === stops.length - 1 ? ' disabled' : ''}>↓</button>
<button type="button" class="remove" data-remove>Remove</button></div></div></li>`;
    }).join('');
    $('#trip-date').value = plan.date;
    $('#no-stops').hidden = stops.length > 0;
    $('#tools').hidden = stops.length === 0;
    update();
  }

  // Everything that depends on the plan but does not need the list to be redrawn.
  function update() {
    const plan = load();
    const stops = current();
    const problems = warnings(plan, stops);
    $('#warnings').hidden = !problems.length;
    $('#warnings').innerHTML = problems.map(esc).join('<br>');
    if (stops.length) {
      $('#open-maps').href = mapsUrl(stops);
      $('#share-wa').href = `https://wa.me/?text=${encodeURIComponent(shareText())}`;
    }
    $('#print-sheet').innerHTML = `<h1>My day in ${esc(SITE.town)}</h1><p>${esc(longDate(plan.date) || 'Date: ____________')}</p>
<table><thead><tr><th>Time</th><th>Stop</th><th>Address</th><th>Phone</th></tr></thead><tbody>${stops.map((s, i) => {
      const d = details(s);
      return `<tr><td>${esc(s.time || '–')}</td><td>${i + 1}. ${esc(d.name)}${d.when ? `<br><small>${esc(d.when)}</small>` : ''}</td><td>${esc(d.address)}</td><td>${esc(d.phone || '–')}</td></tr>`;
    }).join('')}</tbody></table>
${stops.length ? `<p><strong>Google Maps route${stops.length > LIMIT ? ` (first ${LIMIT} stops)` : ''}:</strong><br><a href="${esc(mapsUrl(stops))}">${esc(mapsUrl(stops))}</a></p>` : '<p>No stops yet.</p>'}
<p>Your ${esc(SITE.town)} day, brought to you by ${esc(SITE.sponsor)} · ${esc(SITE.siteName)}</p>`;
  }

  function reorder(ids) {
    const plan = load();
    const byId = new Map(plan.stops.map((s) => [s.id, s]));
    plan.stops = ids.map((id) => byId.get(id)).filter(Boolean);
    save(plan);
    render();
  }
  const order = () => $$('.stop', list).map((li) => li.dataset.id);
  function step(id, by) {
    const ids = order();
    const at = ids.indexOf(id);
    const to = at + by;
    if (to < 0 || to >= ids.length) return;
    [ids[at], ids[to]] = [ids[to], ids[at]];
    reorder(ids);
  }

  list.addEventListener('click', (e) => {
    const li = e.target.closest('.stop');
    if (!li) return;
    const stepper = e.target.closest('[data-step]');
    if (stepper) step(li.dataset.id, Number(stepper.dataset.step));
    if (e.target.closest('[data-remove]')) reorder(order().filter((id) => id !== li.dataset.id));
  });
  list.addEventListener('keydown', (e) => {
    if (!e.target.matches('.handle') || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const id = e.target.closest('.stop').dataset.id;
    step(id, e.key === 'ArrowUp' ? -1 : 1);
    $(`.stop[data-id="${CSS.escape(id)}"] .handle`, list)?.focus();
  });
  list.addEventListener('change', (e) => {
    if (!e.target.matches('[data-time]')) return;
    const plan = load();
    const stop = plan.stops.find((s) => s.id === e.target.closest('.stop').dataset.id);
    if (stop) stop.time = e.target.value;
    save(plan);
    update();
  });

  // Drag to reorder with pointer events, so it works with touch as well as a mouse.
  list.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('.handle');
    if (!handle || e.button > 0) return;
    e.preventDefault();
    const li = handle.closest('.stop');
    li.classList.add('dragging');
    const move = (ev) => {
      const others = $$('.stop', list).filter((el) => el !== li);
      const before = others.find((el) => {
        const r = el.getBoundingClientRect();
        return ev.clientY < r.top + r.height / 2;
      });
      if (before) { if (li.nextElementSibling !== before) list.insertBefore(li, before); }
      else if (list.lastElementChild !== li) list.appendChild(li);
      if (ev.clientY < 80) window.scrollBy(0, -14);
      else if (ev.clientY > window.innerHeight - 80) window.scrollBy(0, 14);
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      reorder(order());
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  });

  $('#trip-date').addEventListener('change', (e) => { const plan = load(); plan.date = e.target.value; save(plan); update(); });
  $('#print').addEventListener('click', () => window.print());
  $('#clear').addEventListener('click', () => { if (confirm('Remove all stops from My Day?')) { save({ date: '', stops: [] }); render(); } });

  $('#copy-link').addEventListener('click', async () => {
    const url = planUrl();
    try {
      await navigator.clipboard.writeText(url);
      toast('Link copied');
    } catch {
      prompt('Copy this link:', url);
    }
  });
  if (navigator.share) {
    const button = $('#share-native');
    button.hidden = false;
    button.addEventListener('click', async () => {
      try { await navigator.share({ title: `My day in ${SITE.town}`, text: shareText() }); } catch { /* closed by the visitor */ }
    });
  }

  // ---------- opening a shared itinerary link ----------
  function readShared() {
    const m = /^#plan=(\d{4}-\d{2}-\d{2})?~(.*)$/.exec(decodeURIComponent(location.hash));
    if (!m) return null;
    const seen = new Set();
    const stops = [];
    for (const part of m[2].split(',').slice(0, 30)) {
      const s = /^([a-z0-9-]+)(?:@([01]\d|2[0-3])([0-5]\d))?$/.exec(part);
      if (s && Object.hasOwn(CATALOG, s[1]) && !seen.has(s[1])) {
        seen.add(s[1]);
        stops.push(newStop(s[1], s[2] ? `${s[2]}:${s[3]}` : ''));
      }
    }
    return stops.length ? { date: m[1] || '', stops } : null;
  }
  function openShared() {
    let shared;
    try { shared = readShared(); } catch { shared = null; }
    if (!shared) return;
    const done = () => { history.replaceState(null, '', location.pathname); $('.shared-offer').hidden = true; render(); };
    const mine = load().stops;
    const same = mine.map((s) => s.id).join() === shared.stops.map((s) => s.id).join();
    if (!mine.length || same) { save(shared); done(); return; }
    const offer = $('.shared-offer');
    offer.hidden = false;
    $('[data-shared="load"]', offer).onclick = () => { save(shared); done(); };
    $('[data-shared="keep"]', offer).onclick = done;
  }

  // Redraw when stops are added from the suggestions or another tab.
  let drawn = '';
  document.addEventListener('myday:change', () => {
    const key = current().map((s) => s.id).join();
    if (key !== drawn && !$('.dragging')) { drawn = key; render(); }
  });
  window.addEventListener('hashchange', openShared);
  render();
  openShared();
})();
