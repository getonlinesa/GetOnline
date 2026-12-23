// The My Day planner page.
(() => {
  const { load, save, details, lookup, link, townBase, newStop, toast, esc, today, $, $$, mapsUrl, LIMIT, NEARBY } = window.MyDay;
  const SITE = window.SITE;
  const CATALOG = window.CATALOG;
  const ROOT = document.body.dataset.root;
  const list = $('#stops');
  const track = window.track || (() => {});

  const longDate = (v) => (v ? new Date(`${v}T00:00:00Z`).toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '');
  const current = () => load().stops.filter(details);

  // The #plan= part, the same on every town site: #plan=YYYY-MM-DD~id@HHMM,id
  function planHash() {
    const plan = load();
    const stops = current().filter((s) => lookup(s.id)).map((s) => (s.time ? `${s.id}@${s.time.replace(':', '')}` : s.id));
    return `#plan=${plan.date}~${stops.join(',')}`;
  }
  // A link that rebuilds this itinerary on another device. Data after # is not sent to the server.
  function planUrl() {
    const plan = load();
    return `${location.origin}${location.pathname}${planHash()}`;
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
<div class="stop-body"><h2><a href="${esc(lookup(s.id) ? link(d) : ROOT)}">${name}</a></h2>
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
    bookDay(plan, stops);
    nearbyLinks();
  }

  // ---------- Nearby towns: open the same plan on the next town's site and keep adding to it ----------
  function nearbyLinks() {
    const box = $('#nearby');
    if (!box || !NEARBY.towns.length) return;
    box.hidden = false;
    const hash = current().length ? planHash() : '';
    $('#nearby-links').innerHTML = NEARBY.towns.map((t) => `<a class="btn btn-line" href="${esc(townBase(t) + 'my-day/' + hash)}">${esc(t.siteName)}${hash ? ': take my day' : ''}</a>`).join('');
  }

  // ---------- Book my whole day ----------
  // One booking request per stop that takes WhatsApp bookings, with the same message as the business page.
  // Other stops get "Check times with the venue" and their phone number if we have one. Nothing is sent until the visitor presses send in WhatsApp.
  const WHAT = { table: 'a table', room: 'a room', tickets: 'tickets', appointment: 'an appointment' };
  const bookPanel = $('#book');
  function bookDay(plan, stops) {
    if (!bookPanel) return;
    bookPanel.hidden = stops.length === 0;
    const n = Math.max(1, Number($('#book-people').value) || 1);
    const name = $('#book-name').value.trim();
    $('#book-note').hidden = Boolean(plan.date && name);
    $('#book-list').innerHTML = stops.map((s) => {
      const d = details(s);
      const c = lookup(s.id) || {};
      const head = `<strong>${s.time ? `${esc(s.time)} ` : ''}${esc(d.name)}</strong>`;
      if (c.booking && c.whatsapp && c.booking.methods.includes('whatsapp')) {
        const msg = `Hi, I found you on ${SITE.siteName}. I'd like to book ${WHAT[c.booking.type] || 'an appointment'} for ${n} ${n === 1 ? 'person' : 'people'} on ${plan.date ? longDate(plan.date) : '[date]'}${s.time ? ` at ${s.time}` : ''}. Name: ${name || '[your name]'}.`;
        return `<li>${head}<a class="btn btn-wa" href="https://wa.me/${esc(c.whatsapp)}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener" data-book-stop="${esc(s.id)}">Request booking</a></li>`;
      }
      if (c.booking) return `<li>${head}<a class="btn btn-line" href="${esc(link(c))}">Book on their page</a></li>`;
      const tel = (d.phone || '').replace(/[^\d+]/g, '');
      return `<li>${head}<span class="fine">No online booking here. Check times with the venue${tel ? `: <a href="tel:${esc(tel)}">${esc(d.phone)}</a>` : '.'}</span></li>`;
    }).join('');
  }
  if (bookPanel) {
    bookPanel.addEventListener('input', (e) => { if (e.target.matches('input')) update(); });
    bookPanel.addEventListener('click', (e) => {
      const a = e.target.closest('[data-book-stop]');
      if (a) track('booking_request', { slug: a.dataset.bookStop, method: 'whatsapp' });
    });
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
    if (e.target.closest('[data-remove]')) {
      const gone = load().stops.find((s) => s.id === li.dataset.id);
      if (gone?.route) track('route_stop_removed', { slug: gone.id, route: gone.route });
      reorder(order().filter((id) => id !== li.dataset.id));
    }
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
  // ---------- anonymous counts when the day is used (Google Maps, WhatsApp, link, print) ----------
  // Which route stops were kept, and which stops end up in the same day. Each version of the day counts once per page view.
  const usedDays = new Set();
  function dayUsed(how) {
    const stops = current().slice(0, LIMIT).filter((s) => /^[a-z0-9-]+$/.test(s.id));
    if (!stops.length || !track.many) return;
    const list = [];
    if (how === 'maps') list.push(['day_opened_in_maps', { slug: stops.filter((s) => s.route).pop()?.route || 'own-day', method: stops.some((s) => s.route) ? 'route' : 'own' }]);
    const sig = `${how}:${stops.map((s) => s.id).join()}`;
    if (!usedDays.has(sig)) {
      usedDays.add(sig);
      for (const s of stops) if (s.route) list.push(['route_stop_kept', { slug: s.id, route: s.route, method: how }]);
      const ids = [...new Set(stops.map((s) => s.id))].sort();
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) list.push(['stop_pair_kept', { slug: ids[i], route: ids[j], method: how }]);
    }
    track.many(list);
  }
  $('#open-maps').addEventListener('click', () => dayUsed('maps'));
  $('#share-wa').addEventListener('click', () => dayUsed('whatsapp'));
  $('#print').addEventListener('click', () => { dayUsed('print'); window.print(); });
  $('#clear').addEventListener('click', () => { if (confirm('Remove all stops from My Day?')) { save({ date: '', stops: [] }); render(); } });

  $('#copy-link').addEventListener('click', async () => {
    dayUsed('link');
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
      try { await navigator.share({ title: `My day in ${SITE.town}`, text: shareText() }); dayUsed('link'); } catch { /* closed by the visitor */ }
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
      if (s && lookup(s[1]) && !seen.has(s[1])) {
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
