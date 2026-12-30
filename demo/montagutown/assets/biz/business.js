// Business page behaviour: photo gallery, open now, booking form, share, featured expiry and tracking.
// Shared by every business page; app.js (My Day, menu, toasts) and track.js load first.
(() => {
  const { $, $$, toast, today } = window.MyDay;
  const CATALOG = window.CATALOG;
  const page = $('.bz');
  if (!page) return;
  const slug = page.dataset.slug;
  const canonical = page.dataset.canonical;
  const name = page.dataset.name;
  const track = (event, extra = {}) => window.track && window.track(event, { slug, ...extra });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  track('page_view');

  // ---------- tracked links ----------
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-track]');
    if (t) track(t.dataset.track, t.dataset.method ? { method: t.dataset.method } : {});
    const add = e.target.closest('[data-add]');
    if (add) {
      const id = add.dataset.add;
      // app.js toggles the stop first; count only additions, and only for business listings.
      setTimeout(() => {
        if (add.getAttribute('aria-pressed') === 'true' && CATALOG[id] && CATALOG[id].type !== 'Event') window.track && window.track('add_to_my_day', { slug: id });
      });
    }
  });

  // ---------- featured badge ends after featured.until (end of that day, SA time) ----------
  $$('.bz-badge[data-featured-until]').forEach((el) => {
    if (el.dataset.featuredUntil < today) { el.remove(); page.classList.remove('is-featured'); }
  });

  // ---------- swipeable gallery ----------
  $$('[data-gallery]').forEach((g) => {
    const track_ = $('.bz-track', g);
    const slides = $$('.bz-slide', g);
    const dots = $$('[data-dot]', g);
    const index = () => Math.round(track_.scrollLeft / Math.max(1, track_.clientWidth));
    const go = (i) => {
      const n = (i + slides.length) % slides.length;
      track_.scrollTo({ left: n * track_.clientWidth, behavior: reduced ? 'auto' : 'smooth' });
    };
    g.addEventListener('click', (e) => {
      const b = e.target.closest('[data-go]');
      if (b) go(index() + Number(b.dataset.go));
      const d = e.target.closest('[data-dot]');
      if (d) go(Number(d.dataset.dot));
      const img = e.target.closest('.bz-slide img');
      if (img && matchMedia('(min-width: 900px)').matches) {
        const box = $('.lightbox');
        $('img', box).src = img.currentSrc || img.src;
        $('img', box).alt = img.alt;
        box.showModal();
      }
    });
    track_.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(index() + 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(index() - 1); }
    });
    let raf;
    track_.addEventListener('scroll', () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => dots.forEach((d, i) => d.toggleAttribute('aria-current', i === index())));
    }, { passive: true });
  });

  // ---------- open now (Africa/Johannesburg) ----------
  const open = $('[data-open]');
  if (open) {
    const week = JSON.parse(open.dataset.open);
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map((p) => [p.type, p.value]));
    const day = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday);
    const now = `${parts.hour}:${parts.minute}`;
    const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const slot = (week[day] || []).find(([a, b]) => now >= a && now < b);
    let text;
    if (slot) text = `<strong>Open now</strong> · closes ${slot[1] === '24:00' ? 'at midnight' : slot[1]}`;
    else {
      let next = '';
      for (let i = 0; i < 8 && !next; i++) {
        const d = (day + i) % 7;
        const s = (week[d] || []).find(([a]) => i > 0 || a > now);
        if (s) next = `opens ${i === 0 ? 'today' : i === 1 ? 'tomorrow' : names[d]} at ${s[0]}`;
      }
      text = `<strong>Closed</strong>${next ? ` · ${next}` : ''}`;
    }
    open.innerHTML = text;
    open.classList.add(slot ? 'is-open' : 'is-closed');
    open.hidden = false;
    $$('tr[data-days]').forEach((tr) => { if (tr.dataset.days.split(',').map(Number).includes(day)) tr.classList.add('is-today'); });
  }

  // ---------- dialogs ----------
  const dialogOpen = (d) => { if (d && !d.open) d.showModal(); };
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) e.target.closest('dialog').close();
    if (e.target.matches('dialog')) e.target.close(); // click on the backdrop
  });

  // ---------- booking request ----------
  const bookDialog = $('#book-dialog');
  const form = $('[data-book]');
  if (form) {
    const custom = 'custom' in form.dataset;
    $$('input[type=date]', form).forEach((d) => { d.min = today; });
    const first = $('input:not([type=hidden]),select,textarea', form);
    $$('[data-open-book]').forEach((b) => b.addEventListener('click', () => { dialogOpen(bookDialog); setTimeout(() => first && first.focus()); }));
    const method = () => form.elements.method.value;
    const emailBox = $('.bz-email-only', form);
    const submit = $('[data-submit]', form);
    const syncMethod = () => {
      const email = method() === 'email';
      if (emailBox) emailBox.hidden = !email;
      if (form.elements.email) form.elements.email.required = email;
      submit.lastChild.textContent = email ? ' Send request' : ' Open WhatsApp';
    };
    form.addEventListener('change', (e) => { if (e.target.name === 'method') syncMethod(); });
    if (form.dataset.wa && form.dataset.email) syncMethod();

    const longDate = (v) => new Date(`${v}T00:00:00Z`).toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    // The message format is fixed by the brief; only the bracketed parts change.
    // booking.fields: one "Label: answer" line per filled-in question, then the visitor's name.
    const customMessage = (f) => {
      const lines = [];
      $$('[data-field]', form).forEach((el) => {
        if (el.dataset.addsTo) return;
        const key = el.dataset.field;
        let v;
        if (el.tagName === 'FIELDSET') v = f.getAll(key).join(', ');
        else {
          v = String(f.get(key) || '').trim();
          if (v && el.type === 'date') v = longDate(v);
          if (el.tagName === 'SELECT') {
            if (v && v === el.dataset.other) v = '';
            const extra = $(`[data-adds-to="${key}"]`, form);
            const more = extra ? String(f.get(extra.dataset.field) || '').trim() : '';
            if (more) v = v ? `${v} / ${more}` : more;
          }
          if (!v && el.tagName === 'SELECT' && f.get(key)) v = f.get(key);
        }
        if (v) lines.push(`${el.dataset.msg}: ${v}`);
      });
      return `Hi, I found you on ${form.dataset.site}. ${form.dataset.ask}\n\n${lines.join('\n')}${lines.length ? '\n\n' : ''}From: ${String(f.get('name')).trim()}`;
    };
    const message = (f) => {
      if (custom) return customMessage(f);
      const n = Number(f.get('people'));
      return `Hi, I found you on ${form.dataset.site}. I'd like to book ${form.dataset.what} for ${n} ${n === 1 ? 'person' : 'people'} on ${longDate(f.get('date'))} at ${f.get('time')}. Name: ${String(f.get('name')).trim()}.`;
    };
    window.BookingMessage = message; // exposed for tests

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(form);
      const status = $('.form-status', form);
      if (method() === 'whatsapp') {
        const url = `https://wa.me/${form.dataset.wa}?text=${encodeURIComponent(message(f))}`;
        track('booking_request', { method: 'whatsapp' });
        status.innerHTML = `WhatsApp should open now. If it didn't, <a href="${url.replace(/"/g, '&quot;')}" target="_blank" rel="noopener">tap here</a>. Nothing is sent until you press send.`;
        window.open(url, '_blank', 'noopener');
        return;
      }
      if (f.get('company')) return; // honeypot: bots fill hidden fields
      const endpoint = window.SITE.endpoints && window.SITE.endpoints.booking;
      track('booking_request', { method: 'email' });
      if (!endpoint) {
        status.innerHTML = '<strong>Preview only:</strong> email booking is not connected yet, so nothing was sent. On the live site the visitor sees: "Request sent; the venue will confirm with you".';
        return;
      }
      status.textContent = 'Sending…';
      try {
        const res = await fetch(endpoint, { method: 'POST', body: JSON.stringify({ slug, date: f.get('date'), time: f.get('time'), people: f.get('people'), answers: custom ? Object.fromEntries([...new Set([...f.keys()])].filter((k) => !['method', 'company', 'cf-turnstile-response'].includes(k)).map((k) => [k, f.getAll(k).join(', ')])) : undefined, name: f.get('name'), email: f.get('email'), message: message(f), turnstile: f.get('cf-turnstile-response') || '' }), headers: { 'content-type': 'application/json' } });
        if (!res.ok) throw new Error(res.status);
        form.reset();
        status.textContent = 'Request sent; the venue will confirm with you.';
      } catch {
        status.textContent = 'That did not send. Please try WhatsApp or call instead.';
      }
    });
  }

  // ---------- share (always the canonical URL, never the preview) ----------
  const shareDialog = $('#share-dialog');
  $$('[data-share]').forEach((b) => b.addEventListener('click', async () => {
    if (navigator.share) {
      track('share_click', { method: 'native' });
      try { await navigator.share({ title: name, text: `${name} on ${window.SITE.siteName}`, url: canonical }); return; } catch (err) { if (err && err.name === 'AbortError') return; }
    }
    dialogOpen(shareDialog);
  }));
  if (shareDialog) {
    shareDialog.addEventListener('click', async (e) => {
      const via = e.target.closest('[data-share-via]');
      if (via) track('share_click', { method: via.dataset.shareVia });
      if (e.target.closest('[data-copy]')) {
        track('share_click', { method: 'copy' });
        try { await navigator.clipboard.writeText(canonical); toast('Link copied'); } catch { prompt('Copy this link:', canonical); }
      }
    });
  }

  // ---------- floating My Day counter: small badge while scrolling down on phones, full pill when scrolling up or near the top ----------
  const float = $('.myday-float');
  if (float) {
    let lastY = scrollY;
    addEventListener('scroll', () => {
      const y = scrollY;
      if (Math.abs(y - lastY) < 8) return;
      float.classList.toggle('mini', y > lastY && y > 300 && matchMedia('(max-width: 759px)').matches);
      lastY = y;
    }, { passive: true });
  }

  // ---------- gentle reveal on scroll (skipped when reduced motion is on) ----------
  if (!reduced && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px' });
    $$('.reveal').forEach((el) => { el.classList.add('will-reveal'); io.observe(el); });
  }
})();
