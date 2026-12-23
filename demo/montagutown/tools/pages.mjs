// Town pages (home, directory, events, things to do, My Day, advertise, sponsor) from templates/*.html,
// with the town's words from data/site.json ("text"), events from data/events.json and places from data/places.json.
// Each template starts with <!--page {json} --> (output file, root, title, description, nav item, extra CSS/JS),
// followed by the <main> content. Tokens:
//   {{siteName}} {{town}} {{sponsor}} {{sponsorLogo}} {{root}} {{heroImage}} {{whatsapp}} {{whatsappDisplay}} {{siteNameUrl}} {{email}} {{updated}}
//   {{t:key}}  a text from site.text (escaped)        {{p:key}}  a list of paragraphs from site.text
//   {{terms}}  the required "I accept the Terms of use and Privacy policy" tick box    {{useLine}}  the line on how details are used
//   <!--events:home|featured|months|types-->, <!--things:sections-->, <!--places:grid--> are filled here;
//   <!--biz:...--> and <!--routes:...--> are filled later by build.mjs.
import { readFile, readdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const d = (v) => new Date(`${v}T00:00:00Z`);
const dayText = (v) => { const x = d(v); return `${DAY[x.getUTCDay()]} ${x.getUTCDate()} ${MONTH[x.getUTCMonth()]} ${x.getUTCFullYear()}`; };

// "Sat 5 December 2026, 09:00 to 13:00" / "Sat 23 January 2027, all day" / "Sat 13 February 2027 to Sun 14 February 2027"
// Kinds of event (data/events.json "category"): the filter chips on the events page and the label on each event.
export const EVENT_TYPES = {
  markets: 'Markets and festivals',
  music: 'Music and shows',
  food: 'Food and drink specials',
  wine: 'Wine and tastings',
  sport: 'Sport and outdoors',
  community: 'Community',
};
const EVENT_KEYS = new Set(['id', 'name', 'date', 'endDate', 'time', 'endTime', 'address', 'geo', 'blurb', 'source', 'featured', 'image', 'category', 'price', 'free', 'repeat', 'until', 'phone', 'link', '$comment']);
const WEEKDAY = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const WEEKDAY_NAME = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const WEEKS_AHEAD = 8;

// "Free", "R80" or "" (not known).
export const priceText = (e) => (e.free ? 'Free' : e.price ? String(e.price) : '');
// "Every Tuesday, 18:00 to 21:00"
export const repeatText = (e) => (e.repeat ? `Every ${WEEKDAY_NAME[WEEKDAY[e.repeat.slice(7)]]}${e.time ? `, ${e.time}${e.endTime ? ` to ${e.endTime}` : ''}` : ''}` : '');

// Weekly events ("repeat": "weekly:tue") become one dated event per week for the next WEEKS_AHEAD weeks,
// from the later of "date" and today, and not after "until". Each copy keeps the series id in "series";
// all copies share one event page (events/<series>/). Other events pass through with series = id.
export function expandEvents(events, today) {
  const out = [];
  for (const e of events) {
    if (!e.repeat) { out.push({ ...e, series: e.id }); continue; }
    const want = WEEKDAY[e.repeat.slice(7)];
    const start = d(e.date > today ? e.date : today);
    while (start.getUTCDay() !== want) start.setUTCDate(start.getUTCDate() + 1);
    for (let i = 0; i < WEEKS_AHEAD; i++) {
      const day = new Date(start);
      day.setUTCDate(start.getUTCDate() + i * 7);
      const iso = day.toISOString().slice(0, 10);
      if (e.until && iso > e.until) break;
      out.push({ ...e, id: `${e.id}-${iso}`, date: iso, endDate: undefined, series: e.id });
    }
  }
  return out;
}

export function whenText(e) {
  if (e.endDate && e.endDate !== e.date) return `${dayText(e.date)} to ${dayText(e.endDate)}`;
  // Imported events that list no time just show the day (the source didn't say "all day").
  if (!e.time) return e.source ? dayText(e.date) : `${dayText(e.date)}, all day`;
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
    // "sampleEvents": false in data/site.json = the events are real (e.g. from the tourism bureau) while listings are still samples.
    if (site.sampleMode && site.sampleEvents !== false && e.name && !/^Sample event/i.test(e.name)) warn(at, 'sample mode is on but the name does not start with "Sample event".');
    if (e.category && !EVENT_TYPES[e.category]) fail(at, `unknown "category" "${e.category}". Use one of: ${Object.keys(EVENT_TYPES).join(', ')}.`);
    if (e.repeat && !/^weekly:(mon|tue|wed|thu|fri|sat|sun)$/.test(e.repeat)) fail(at, '"repeat" must be like "weekly:tue".');
    if (e.repeat && e.endDate && e.endDate !== e.date) fail(at, 'a weekly event cannot also run over several days ("endDate").');
    if (e.until && !/^\d{4}-\d{2}-\d{2}$/.test(e.until)) fail(at, '"until" must be like 2027-03-31.');
    if (e.free != null && typeof e.free !== 'boolean') fail(at, '"free" must be true or false.');
    if (e.free && e.price) warn(at, 'both "free" and "price" are set; the page shows "Free".');
    if (e.link && !/^https:\/\//.test(e.link)) fail(at, '"link" must start with https://.');
    if (e.phone && !/^\+?[0-9 ]{9,16}$/.test(e.phone)) fail(at, '"phone" must be like +27 23 000 0000.');
    for (const k of Object.keys(e)) if (!EVENT_KEYS.has(k)) warn(at, `unknown field "${k}" (typo?).`);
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
      url: `events/${e.series || e.id}/`, date: e.date, endDate: e.endDate || e.date, time: e.time || '', when: whenText(e),
      ...(e.source ? { source: e.source.name } : {}),
      ...(e.category ? { cat: e.category } : {}), ...(e.free ? { free: true } : {}), ...(e.price && !e.free ? { price: String(e.price) } : {}),
      ...(e.repeat ? { repeat: repeatText(e) } : {}),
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

export function eventArticle(e, root, h, esc) {
  const x = d(e.date);
  const src = e.source ? `<p class="source">Imported from <a href="${/^https?:/.test(e.source.url) ? esc(e.source.url) : root + esc(e.source.url.replace(/^\//, ''))}" target="_blank" rel="noopener nofollow">${esc(e.source.name)}</a></p>` : '';
  const url = `${root}events/${esc(e.series || e.id)}/`;
  const tags = [e.category ? `<span class="tag">${esc(EVENT_TYPES[e.category])}</span>` : '', priceText(e) ? `<span class="tag${e.free ? ' tag-free' : ''}">${esc(priceText(e))}</span>` : '', e.repeat ? `<span class="tag tag-repeat">${esc(repeatText(e).split(',')[0])}</span>` : ''].join('');
  return `<article class="event" data-end="${e.endDate || e.date}" data-source="${e.source ? 'imported' : 'local'}" data-id="${esc(e.id)}">
<div class="date" aria-hidden="true"><strong>${x.getUTCDate()}</strong><span>${MONTH[x.getUTCMonth()].slice(0, 3)}</span><small>${x.getUTCFullYear()}</small></div>
<div class="event-body"><${h}><a href="${url}">${esc(e.name)}</a></${h}>${tags ? `<p class="tags">${tags}</p>` : ''}<p class="meta">${esc(whenText(e))} · ${esc(e.address || '')}</p><p>${esc(e.blurb || '')}</p>
${src}
<div class="actions"><button type="button" class="btn btn-add " data-add="${esc(e.id)}" aria-pressed="false">Add to my day</button><a class="btn btn-line" href="${url}">Details</a></div></div></article>`;
}

function blocks(events, places, site, root, esc, today) {
  const upcoming = events.filter((e) => (e.endDate || e.date) >= today).sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  const featured = upcoming.filter((e) => e.featured).map((e) => `<div class="featured-event" data-end="${e.endDate || e.date}"><img src="${root}${esc((e.image || 'assets/img/event-3.svg').replace(/^\//, ''))}" alt="" width="800" height="600"><div><span class="badge inline">Featured event</span><h2>${esc(e.name)}</h2><p class="meta">${esc(whenText(e))} · ${esc(e.address || '')}</p><p>${esc(e.blurb || '')}</p><div class="actions"><button type="button" class="btn btn-add " data-add="${e.id}" aria-pressed="false">Add to my day</button><a class="btn btn-line" href="${root}events/${esc(e.series || e.id)}/">Details</a></div></div></div>`).join('');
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
    'events:home': upcoming.filter((e, i, all) => all.findIndex((x) => (x.series || x.id) === (e.series || e.id)) === i).slice(0, 8).map((e) => eventArticle(e, root, 'h3', esc)).join(''),
    'events:featured': featured,
    'events:months': monthHtml,
    'events:types': Object.entries(EVENT_TYPES).map(([k, label]) => `<button type="button" class="chip" data-type-filter="${k}" aria-pressed="false">${esc(label)}</button>`).join(''),
    'things:sections': things,
    'places:grid': placeCards,
  };
}

// Adds ?v=<content hash> to a local asset so browsers and the home-screen app fetch a changed file straight away.
const withVersion = (ROOT, rel) => {
  if (/^https?:|[?#]/.test(rel)) return rel;
  try { return `${rel}?v=${createHash('sha1').update(readFileSync(join(ROOT, rel))).digest('hex').slice(0, 8)}`; } catch { return rel; }
};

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
      if (a === 'terms') return ctx.termsBox(root);
      if (a === 'useLine') return esc(ctx.USE_LINE);
      const v = {
        siteName: site.siteName, town: site.town, sponsor: site.sponsor.name, sponsorLogo: (site.sponsor.logo || '/assets/img/patron.png').replace(/^\//, ''), root, whatsapp: site.whatsapp,
        whatsappDisplay: site.whatsappDisplay || site.whatsapp, siteNameUrl: encodeURIComponent(site.siteName),
        heroImage: withVersion(ROOT, (site.heroImage || '/assets/img/hero.svg').replace(/^\//, '')),
        email: site.email || 'letsgo@getonlinesa.co.za', updated: ctx.today,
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
${meta.leaflet ? `<link rel="stylesheet" href="${root}assets/vendor/leaflet/leaflet.css?v=1.9.4">\n<script src="${root}assets/vendor/leaflet/leaflet.js?v=1.9.4" defer></script>\n` : ''}<meta property="og:type" content="website"><meta property="og:site_name" content="${esc(site.siteName)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(canonical)}">`;
    const js = { track: versions.track, routes: versions.routesjs, planner: versions.planner, map: versions.map };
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
