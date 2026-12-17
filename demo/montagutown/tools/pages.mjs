// Town pages (home, directory, events, things to do, My Day, advertise, sponsor) from templates/*.html,
// with the town's words from data/site.json ("text"), events from data/events.json and places from data/places.json.
// Each template starts with <!--page {json} --> (output file, root, title, description, nav item, extra CSS/JS),
// followed by the <main> content. Tokens:
//   {{siteName}} {{town}} {{sponsor}} {{root}} {{heroImage}} {{whatsapp}} {{whatsappDisplay}} {{siteNameUrl}}
//   {{t:key}}  a text from site.text (escaped)        {{p:key}}  a list of paragraphs from site.text
//   <!--events:home|featured|months-->, <!--things:sections-->, <!--places:grid--> are filled here;
//   <!--biz:...--> and <!--routes:...--> are filled later by build.mjs.
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const d = (v) => new Date(`${v}T00:00:00Z`);
const dayText = (v) => { const x = d(v); return `${DAY[x.getUTCDay()]} ${x.getUTCDate()} ${MONTH[x.getUTCMonth()]} ${x.getUTCFullYear()}`; };

// "Sat 5 December 2026, 09:00 to 13:00" / "Sat 23 January 2027, all day" / "Sat 13 February 2027 to Sun 14 February 2027"
export function whenText(e) {
  if (e.endDate && e.endDate !== e.date) return `${dayText(e.date)} to ${dayText(e.endDate)}`;
  if (!e.time) return `${dayText(e.date)}, all day`;
  return `${dayText(e.date)}, ${e.time}${e.endTime ? ` to ${e.endTime}` : ''}`;
}

export function validateEvents(events, places, site, { fail, warn }) {
  const ids = new Set();
  for (const e of events) {
    const at = `data/events.json (${e.id || e.name || '?'})`;
    if (!/^[a-z0-9-]+$/.test(e.id || '')) fail(at, 'each event needs an "id" of lower-case letters, numbers and hyphens.');
    if (ids.has(e.id)) fail(at, 'this id is used twice.');
    ids.add(e.id);
    if (!e.name) fail(at, 'missing "name".');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date || '')) fail(at, '"date" must be like 2027-03-06.');
    if (e.endDate && !/^\d{4}-\d{2}-\d{2}$/.test(e.endDate)) fail(at, '"endDate" must be like 2027-03-07.');
    for (const k of ['time', 'endTime']) if (e[k] && !/^([01]\d|2[0-3]):[0-5]\d$/.test(e[k])) fail(at, `"${k}" must be like 09:30.`);
    if (site.sampleMode && e.name && !/^Sample event/i.test(e.name)) warn(at, 'sample mode is on but the name does not start with "Sample event".');
  }
  for (const p of places) {
    const at = `data/places.json (${p.id || p.name || '?'})`;
    if (!/^[a-z0-9-]+$/.test(p.id || '')) fail(at, 'each place needs an "id".');
    if (ids.has(p.id)) fail(at, 'this id is already used by an event or place.');
    ids.add(p.id);
    if (site.sampleMode && p.name && !/^Sample Place/i.test(p.name)) warn(at, 'sample mode is on but the name does not start with "Sample Place".');
  }
}

// Planner catalogue entries for events and places.
export function catalogEntries(events, places, site) {
  const out = {};
  for (const e of events) {
    out[e.id] = {
      name: e.name, type: 'Event', address: e.address || site.town, phone: '',
      ...(e.geo ? { lat: e.geo.lat, lng: e.geo.lng } : { mapQuery: e.address || site.town }),
      url: 'events/', date: e.date, endDate: e.endDate || e.date, time: e.time || '', when: whenText(e),
      ...(e.source ? { source: e.source.name } : {}),
    };
  }
  for (const p of places) {
    out[p.id] = {
      name: p.name, type: p.type || 'Attraction', address: p.address || site.town, phone: '',
      ...(p.geo ? { lat: p.geo.lat, lng: p.geo.lng } : { mapQuery: `${p.name}, ${site.town}` }),
      url: `things-to-do/#${p.id}`, img: (p.image || '').replace(/^\//, ''),
    };
  }
  return out;
}

function eventArticle(e, root, h, esc) {
  const x = d(e.date);
  const src = e.source ? `<p class="source">Imported from <a href="${/^https?:/.test(e.source.url) ? esc(e.source.url) : root + esc(e.source.url.replace(/^\//, ''))}" target="_blank" rel="noopener nofollow">${esc(e.source.name)}</a></p>` : '';
  return `<article class="event" data-end="${e.endDate || e.date}" data-source="${e.source ? 'imported' : 'local'}">
<div class="date" aria-hidden="true"><strong>${x.getUTCDate()}</strong><span>${MONTH[x.getUTCMonth()].slice(0, 3)}</span><small>${x.getUTCFullYear()}</small></div>
<div class="event-body"><${h}>${esc(e.name)}</${h}><p class="meta">${esc(whenText(e))} · ${esc(e.address || '')}</p><p>${esc(e.blurb || '')}</p>
${src}
<div class="actions"><button type="button" class="btn btn-add " data-add="${e.id}" aria-pressed="false">Add to my day</button></div></div></article>`;
}

function blocks(events, places, site, root, esc, today) {
  const upcoming = events.filter((e) => (e.endDate || e.date) >= today).sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  const featured = upcoming.filter((e) => e.featured).map((e) => `<div class="featured-event" data-end="${e.endDate || e.date}"><img src="${root}${esc((e.image || 'assets/img/event-3.svg').replace(/^\//, ''))}" alt="" width="800" height="600"><div><span class="badge inline">Featured event</span><h2>${esc(e.name)}</h2><p class="meta">${esc(whenText(e))} · ${esc(e.address || '')}</p><p>${esc(e.blurb || '')}</p><button type="button" class="btn btn-add " data-add="${e.id}" aria-pressed="false">Add to my day</button></div></div>`).join('');
  const months = [];
  for (const e of upcoming) {
    const key = e.date.slice(0, 7);
    if (!months.length || months[months.length - 1].key !== key) months.push({ key, list: [] });
    months[months.length - 1].list.push(e);
  }
  const monthHtml = months.map((m) => `<div class="month"><h3>${MONTH[Number(m.key.slice(5)) - 1]} ${m.key.slice(0, 4)}</h3><div class="event-list">${m.list.map((e) => eventArticle(e, root, 'h4', esc)).join('')}</div></div>`).join('');
  const things = (site.text?.thingsSections || []).map((s, i) => `<section class="wrap section split${i % 2 ? ' flip' : ''}" id="${esc(s.id)}"><img class="rounded" src="${root}${esc(s.image.replace(/^\//, ''))}" alt="${esc(s.alt || '')}" width="800" height="600" loading="lazy"><div><h2>${esc(s.title)}</h2>${(s.paragraphs || []).map((p) => `<p>${esc(p)}</p>`).join('')}${s.link ? `<a class="btn btn-line" href="${root}${esc(s.link.href.replace(/^\//, ''))}">${esc(s.link.label)}</a>` : ''}${s.illustration ? '<p class="fine"><small style="font-size:.6rem;opacity:.5;letter-spacing:.02em">Illustration</small></p>' : s.credit ? `<p class="fine">Photo: ${/^https:\/\//.test(s.creditUrl || '') ? `<a href="${esc(s.creditUrl)}" target="_blank" rel="noopener">${esc(s.credit)}</a>` : esc(s.credit)}</p>` : ''}</div></section>`).join('');
  const placeCards = places.map((p) => `<article class="card" id="${p.id}"><div class="card-img"><img src="${root}${esc((p.image || '').replace(/^\//, ''))}" alt="" width="800" height="600" loading="lazy"></div><div class="card-body"><h3>${esc(p.name)}</h3><p>${esc(p.blurb || '')}</p><div class="actions"><button type="button" class="btn btn-add " data-add="${p.id}" aria-pressed="false">Add to my day</button></div></div></article>`).join('');
  return {
    'events:home': upcoming.slice(0, 8).map((e) => eventArticle(e, root, 'h3', esc)).join(''),
    'events:featured': featured,
    'events:months': monthHtml,
    'things:sections': things,
    'places:grid': placeCards,
  };
}

export async function renderPages(ROOT, ctx) {
  const { site, esc, frameHead, frameFoot, events, places, today, versions } = ctx;
  const dir = join(ROOT, 'templates');
  if (!existsSync(dir)) return [];
  const out = [];
  for (const f of (await readdir(dir)).filter((x) => x.endsWith('.html')).sort()) {
    const src = await readFile(join(dir, f), 'utf8');
    const m = /^<!--page (\{.*?\}) -->\n([\s\S]*)$/.exec(src);
    if (!m) { ctx.warn(`templates/${f}`, 'missing the <!--page {...} --> line; skipped.'); continue; }
    const meta = JSON.parse(m[1]);
    const root = meta.root;
    const text = site.text || {};
    const fill = (s, escape = true) => s.replace(/\{\{(\w+)(?::(\w+))?\}\}/g, (all, a, b) => {
      if (a === 't') return escape ? esc(text[b] ?? '') : text[b] ?? '';
      if (a === 'p') return [].concat(text[b] || []).map((p) => `<p>${esc(p)}</p>`).join('');
      const v = {
        siteName: site.siteName, town: site.town, sponsor: site.sponsor.name, root, whatsapp: site.whatsapp,
        whatsappDisplay: site.whatsappDisplay || site.whatsapp, siteNameUrl: encodeURIComponent(site.siteName),
        heroImage: (site.heroImage || '/assets/img/hero.svg').replace(/^\//, ''),
      }[a];
      if (v == null) { ctx.warn(`templates/${f}`, `unknown token ${all}`); return all; }
      return escape && a !== 'siteNameUrl' ? esc(v) : v;
    });
    let main = fill(m[2]);
    const b = blocks(events, places, site, root, esc, today);
    for (const [k, html] of Object.entries(b)) main = main.replace(`<!--${k}--><!--/${k}-->`, `<!--${k}-->${html}<!--/${k}-->`);
    const title = fill(meta.title, false);
    const description = fill(meta.description, false);
    const canonical = `${site.domain}/${meta.out.replace(/index\.html$/, '')}`;
    const head = `${['styles', ...(meta.css || [])].map((c) => `<link rel="stylesheet" href="${root}assets/${c === 'styles' ? 'styles' : c}.css?v=${versions[c === 'styles' ? 'site' : `${c}css`]}">`).join('\n')}
<meta property="og:type" content="website"><meta property="og:site_name" content="${esc(site.siteName)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(canonical)}">`;
    const js = { track: versions.track, routes: versions.routesjs, planner: versions.planner };
    const scripts = [`<script src="${root}assets/data.js?v=${versions.data}" defer></script>`,
      ...(meta.js || []).filter((x) => x === 'track').map((x) => `<script src="${root}assets/${x}.js?v=${js[x]}" defer></script>`),
      `<script src="${root}assets/app.js?v=${versions.app}" defer></script>`,
      ...(meta.js || []).filter((x) => x !== 'track').map((x) => `<script src="${root}assets/${x}.js?v=${js[x]}" defer></script>`)].join('\n');
    const page = frameHead(site, { title, description, canonical, root, extraHead: head, bodyClass: meta.bodyClass || '', current: meta.current || '' })
      + '\n' + main + frameFoot(site, root, scripts);
    out.push([meta.out, page]);
  }
  return out;
}
