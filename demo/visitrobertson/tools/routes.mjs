// Routes: ready-made days out, built from data/routes/<slug>.json by tools/build.mjs.
// Each route becomes /routes/<slug>/, plus the /routes/ index, the home "Recommended routes" strip
// and the planner's "Start from a route" list. Stops load into the same My Day planner (myday:<site id>).
// See README-businesses.md, "How to add a new route in 10 minutes".
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const ROUTE_KEYS = new Set(['slug', 'title', 'seoTitle', 'intro', 'description', 'goodFor', 'heroImage', 'stops', 'featuredStops', 'tips', 'crossTown', 'sources', 'sponsor', '$comment']);
const STOP_KEYS = new Set(['name', 'town', 'type', 'businessSlug', 'geo', 'geoTodo', 'geoNote', 'note', 'suggestedTime', 'featured', 'days', 'photo', 'website', 'address', 'addressSource', '$comment']);

export const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
// Stops without a business page get a catalogue id of their own, the same in every route.
export const placeId = (stop) => `place-${slugify(stop.name)}`;
const stopId = (stop) => stop.businessSlug || placeId(stop);
// Every stop opens a page on a town site: its business page, the business page on a neighbouring town site
// ("website" pointing at one of the town domains), or a stop page of its own at /places/<name>/ built from the route data.
const TOWN_HOSTS = /^https:\/\/(www\.)?(visitrobertson|montagutown|visitmcgregor|visitbonnievale)\.co\.za\//;
const townPage = (s) => !s.businessSlug && s.website && TOWN_HOSTS.test(s.website);
export const placePath = (s) => `places/${s.id.replace(/^place-/, '')}/`;
export const stopHref = (s, root) => (s.businessSlug ? `${root}${s.businessSlug}/` : townPage(s) ? s.website : `${root}${placePath(s)}`);

// Straight-line distance in km (haversine).
function km(a, b) {
  const R = 6371;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// ---------------------------------------------------------------- loading and validation
export function validateRoute(r, file, { site, businesses, fail, warn }) {
  const where = `data/routes/${file}`;
  const max = site.routes?.maxFeaturedStops ?? 2;
  for (const k of Object.keys(r)) if (!ROUTE_KEYS.has(k)) warn(where, `unknown field "${k}" (typo?). It is ignored.`);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(r.slug || '')) fail(where, `bad slug "${r.slug ?? ''}". Use lower-case letters, numbers and single hyphens.`);
  else if (`${r.slug}.json` !== file) fail(where, `the file name must match the slug: rename it to ${r.slug}.json.`);
  for (const k of ['title', 'intro', 'description']) if (!r[k] || typeof r[k] !== 'string') fail(where, `missing "${k}".`);
  if (r.description && r.description.length > 160) warn(where, `description is ${r.description.length} characters; search engines show about 155.`);
  if (r.seoTitle && r.seoTitle.length > 70) warn(where, `seoTitle is ${r.seoTitle.length} characters; search engines show about 60.`);
  if (!Array.isArray(r.goodFor) || !r.goodFor.length) warn(where, 'add a few "goodFor" tags, e.g. ["Families", "Wine lovers"].');
  if (!r.heroImage?.src) fail(where, 'missing heroImage.src.');
  else if (!existsSync(join(site._root, r.heroImage.src.replace(/^\//, '')))) fail(where, `hero image not found: ${r.heroImage.src}. Put the original in data/route-photos/${r.slug}/ and run npm run images in tools/.`);
  if (r.heroImage?.src && !r.heroImage.alt) fail(where, 'heroImage needs "alt" text.');
  if (!Array.isArray(r.stops) || r.stops.length < 2) fail(where, 'a route needs at least 2 stops.');
  const entries = r.featuredStops?.entries || [];
  if (r.featuredStops?.max != null && r.featuredStops.max > max) warn(where, `featuredStops.max is ${r.featuredStops.max}, but the site allows ${max}. The site limit is used.`);
  const limit = Math.min(max, r.featuredStops?.max ?? max);
  let featured = 0;
  const seen = new Set();
  (r.stops || []).forEach((s, i) => {
    const at = `${where} stop ${i + 1}${s?.name ? ` (${s.name})` : ''}`;
    for (const k of Object.keys(s || {})) if (!STOP_KEYS.has(k)) warn(at, `unknown field "${k}" (typo?). It is ignored.`);
    if (!s?.name) return fail(at, 'missing "name".');
    if (!s.town) fail(at, 'missing "town".');
    if (!s.type) warn(at, 'add a "type", e.g. "Wine estate" or "Viewpoint".');
    if (s.suggestedTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.suggestedTime)) fail(at, `suggestedTime must be like 09:30, not "${s.suggestedTime}".`);
    if (s.geo) { if (typeof s.geo.lat !== 'number' || typeof s.geo.lng !== 'number') fail(at, '"geo" needs numeric lat and lng.'); }
    else if (!s.geoTodo && !s.businessSlug) fail(at, 'no "geo". Add verified coordinates (or a businessSlug whose page has them), or a "geoTodo" note saying what still needs checking. Don\'t guess.');
    if (s.photo) {
      if (!s.photo.src) fail(at, '"photo" needs "src", e.g. "/assets/routes/<route>/stop-montagu.webp".');
      else if (!existsSync(join(site._root, s.photo.src.replace(/^\//, '')))) fail(at, `photo not found: ${s.photo.src}. Put the original in data/route-photos/${r.slug}/ and run npm run images in tools/.`);
      if (!s.photo.alt) fail(at, '"photo" needs "alt" text describing the picture.');
      if (!s.photo.credit && !s.photo.illustration) fail(at, '"photo" needs "credit" (who took it, and the licence if it is not yours). Only use photos you have the right to use.');
    }
    if (s.website && !/^https:\/\/[^\s"<>]+$/.test(s.website)) fail(at, '"website" must be a full https:// address.');
    if (s.businessSlug && !businesses.has(s.businessSlug)) fail(at, `businessSlug "${s.businessSlug}" has no file in data/businesses/.`);
    const id = stopId(s);
    if (seen.has(id)) fail(at, 'this stop is in the route twice.');
    seen.add(id);
    if (s.featured) {
      const e = entries.find((x) => (x.businessSlug && x.businessSlug === s.businessSlug) || (x.name && x.name === s.name));
      if (!e) fail(at, 'featured stop has no entry in featuredStops.entries (with an "until" date).');
      else if (!/^\d{4}-\d{2}-\d{2}$/.test(e.until || '')) fail(at, 'featured stop needs "until" like 2027-03-31.');
      if (!s.businessSlug) warn(at, 'featured stops are normally paying businesses with a page (businessSlug).');
      if (site.sampleMode && !/^Sample Business/i.test(s.name)) warn(at, 'sample mode is on but this featured stop is not labelled "Sample Business".');
      if (!e?.until || e.until >= site._today) featured++;
    }
  });
  if (r.sponsor) {
    if (!r.sponsor.name || !r.sponsor.logo || !r.sponsor.line) fail(where, '"sponsor" needs "name", "logo" and "line".');
    else if (!existsSync(join(site._root, r.sponsor.logo.replace(/^\//, '')))) fail(where, `sponsor logo not found: ${r.sponsor.logo}.`);
    if (r.sponsor.until && !/^\d{4}-\d{2}-\d{2}$/.test(r.sponsor.until)) fail(where, 'sponsor "until" must be like 2027-03-31.');
  }
  if (featured > limit) fail(where, `${featured} featured stops are live; the most allowed is ${limit}.`);
  const times = (r.stops || []).map((s) => s?.suggestedTime).filter(Boolean);
  if (times.some((t, i) => i && t < times[i - 1])) warn(where, 'suggested times are out of order.');
  for (const x of r.crossTown || []) if (!x.town || !/^https:\/\//.test(x.site || '')) fail(where, 'each crossTown entry needs "town" and "site" (https://...).');
  for (const t of r.tips || []) for (const l of t.links || []) if (!/^https?:\/\//.test(l.url || '')) fail(where, `tip link "${l.label}" needs a full https:// url.`);
}

// Resolves featured expiry, ids, distance and time span. Expired featured stops are dropped.
// The picture beside a stop: its own "photo", else the business page's first real photo, else an empty slot.
function stopPhoto(s, b, site) {
  if (s.photo?.src) {
    const src = s.photo.src.replace(/^\//, '');
    const small = src.replace(/\.webp$/, '-800.webp');
    return { src: existsSync(join(site._root, small)) ? small : src, alt: s.photo.alt || '', credit: s.photo.credit || '', creditUrl: /^https:\/\//.test(s.photo.creditUrl || '') ? s.photo.creditUrl : '', illustration: !!s.photo.illustration };
  }
  const first = b?._photos?.[0];
  if (first && !/\.svg$/.test(first.src)) {
    const src = first.src.replace(/^\//, '');
    const small = src.replace(/\.webp$/, '-800.webp');
    return { src: existsSync(join(site._root, small)) ? small : src, alt: '', credit: '', placeholder: first.placeholder };
  }
  return null;
}
// The picture beside a stop. Its unique illustration (tools/stopart.mjs, written to assets/img/stops/) is on the front;
// when there is a real photo (the stop's own "photo", or a real photo on the business page) the card flips over to it
// on hover or tap. Otherwise the illustration stands alone.
// Generated pictures get a tiny, faded "Illustration" tag instead of a photo credit ("illustration": true in the data).
export const ILLUS_TAG = '<small style="font-size:.6rem;opacity:.5;letter-spacing:.02em">Illustration</small>';
const creditHtml = (p, esc) => (p.illustration ? ILLUS_TAG : p.credit ? `Photo: ${p.creditUrl ? `<a href="${esc(p.creditUrl)}" target="_blank" rel="noopener">${esc(p.credit)}</a>` : esc(p.credit)}` : '');
function stopPhotoHtml(s, name, root) {
  const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const p = s._photo && !s._photo.placeholder ? s._photo : null;
  const art = `<img src="${root}assets/img/stops/${esc(s.id)}.svg" alt="" width="800" height="600" loading="lazy">`;
  if (!p) return `<figure class="rt-stop-photo" aria-hidden="true">${art}</figure>`;
  return `<figure class="rt-stop-photo rt-flip"><button type="button" class="rt-flip-card" data-flip aria-pressed="false" aria-label="Show a real photo of ${name}"><span class="rt-flip-face rt-flip-front">${art}<span class="rt-flip-hint" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M20 12a8 8 0 1 1-2.34-5.66" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M20 4v4.5h-4.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span></span><span class="rt-flip-face rt-flip-back"><img src="${root}${esc(p.src)}" alt="${p.alt ? esc(p.alt) : name}" width="800" height="600" loading="lazy"></span></button>${p.credit || p.illustration ? `<figcaption>${creditHtml(p, esc)}</figcaption>` : ''}</figure>`;
}
export function prepareRoute(r, { site, businessBySlug }) {
  const entries = r.featuredStops?.entries || [];
  const stops = [];
  for (const s of r.stops) {
    const e = s.featured ? entries.find((x) => (x.businessSlug && x.businessSlug === s.businessSlug) || (x.name && x.name === s.name)) : null;
    const until = e?.until || '';
    if (s.featured && until && until < site._today) continue;
    const b = s.businessSlug ? businessBySlug.get(s.businessSlug) : null;
    stops.push({ ...s, id: stopId(s), until: s.featured ? until : '', business: b, geo: s.geo || (b?.geo ?? null), _photo: stopPhoto(s, b, site) });
  }
  const geo = stops.every((s) => s.geo);
  let distance = 0;
  if (geo) for (let i = 1; i < stops.length; i++) distance += km(stops[i - 1].geo, stops[i].geo);
  const times = stops.map((s) => s.suggestedTime).filter(Boolean);
  const heroRel = r.heroImage.src.replace(/^\//, '');
  const small = heroRel.replace(/\.webp$/, '-800.webp');
  return {
    ...r,
    _stops: stops,
    _distance: geo && stops.length > 1 ? Math.max(1, Math.round(distance)) : null,
    _span: times.length > 1 ? [times[0], times[times.length - 1]] : null,
    _hero: heroRel,
    _heroSmall: existsSync(join(site._root, small)) ? small : heroRel,
    _url: `routes/${r.slug}/`,
  };
}

// The place a stop is routed to in Google Maps: coordinates when verified, otherwise a search by name.
const mapsPlace = (s, site) => (s.geo ? `${s.geo.lat},${s.geo.lng}` : `${s.name.replace(/^Sample Business:\s*/i, '')}, ${s.town}, ${site.region || 'Western Cape'}`);
export function mapsUrl(stops, site) {
  const used = stops.slice(0, 10).map((s) => mapsPlace(s, site));
  // No origin: Google Maps starts from the visitor's current location. dir_action=navigate starts turn-by-turn
  // navigation in the app where it can; otherwise Google shows the route.
  const p = new URLSearchParams({ api: '1', travelmode: 'driving', dir_action: 'navigate' });
  p.set('destination', used[used.length - 1]);
  if (used.length > 1) p.set('waypoints', used.slice(0, -1).join('|'));
  return `https://www.google.com/maps/dir/?${p}`;
}
const planHash = (route) => `#plan=~${route._stops.map((s) => (s.suggestedTime ? `${s.id}@${s.suggestedTime.replace(':', '')}` : s.id)).join(',')}`;

// Catalogue entries for stops without a business page, so the planner, print sheet and Maps link can show them.
export function placeEntries(routes, site) {
  const out = {};
  for (const r of routes) {
    for (const s of r._stops) {
      if (s.businessSlug || out[s.id]) continue;
      out[s.id] = {
        name: s.name, type: s.type || 'Place', address: s.address || s.town, phone: '',
        ...(s.geo ? { lat: s.geo.lat, lng: s.geo.lng } : { mapQuery: mapsPlace(s, site) }),
        url: townPage(s) ? s.website : placePath(s), img: r._heroSmall, blurb: s.note || '', place: true, ...(s.days ? { when: s.days } : {}),
      };
    }
  }
  return out;
}
// window.ROUTES for routes.js: just enough to load a route and count its stops.
export function routesForBrowser(routes) {
  return Object.fromEntries(routes.map((r) => [r.slug, { title: r.title, url: r._url, stops: r._stops.map((s) => ({ id: s.id, time: s.suggestedTime || '', ...(s.until ? { until: s.until } : {}) })) }]));
}

// ---------------------------------------------------------------- HTML pieces
const facts = (r, esc) => [
  `<span data-route-count="${r.slug}">${r._stops.length} stops</span>`,
  r._span ? `<span>${esc(r._span[0])} to ${esc(r._span[1])}</span>` : '',
  r._distance ? `<span title="Straight-line distance between the stops; the road is longer">about ${r._distance} km between stops</span>` : '',
].filter(Boolean).join('<span aria-hidden="true"> · </span>');

export function routeCard(r, root, { esc, compact = false, eager = false, viewButton = !compact, viewOnly = false } = {}) {
  return `<article class="rt-card${compact ? ' rt-card--compact' : ''}">
<a class="rt-card-img" href="${root}${r._url}" tabindex="-1" aria-hidden="true"><img src="${root}${r._heroSmall}" alt="" width="800" height="500"${eager ? '' : ' loading="lazy"'}></a>
<div class="rt-card-body"><h3><a href="${root}${r._url}">${esc(r.title)}</a></h3>
${compact ? '' : `<ul class="rt-tags" aria-label="Good for">${(r.goodFor || []).map((g) => `<li>${esc(g)}</li>`).join('')}</ul>`}
<p class="rt-facts">${facts(r, esc)}</p>
<div class="actions">${viewOnly ? `<a class="btn btn-gold" href="${root}${r._url}">View this route</a>` : `${viewButton ? `<a class="btn btn-line" href="${root}${r._url}">View route</a>` : ''}<button type="button" class="btn btn-gold" data-route-load="${r.slug}">Load this route</button>`}</div>
</div></article>`;
}

// A schematic map: verified stops as numbered pins, joined in visiting order. No map service, no cookies.
function schematicMap(r, esc) {
  const pts = r._stops.map((s, i) => ({ s, n: i + 1 })).filter((p) => p.s.geo);
  const missing = r._stops.filter((s) => !s.geo);
  if (pts.length < 2) return '';
  const W = 640; const H = 380; const pad = 46;
  const lat0 = pts.reduce((a, p) => a + p.s.geo.lat, 0) / pts.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xs = pts.map((p) => p.s.geo.lng * k);
  const ys = pts.map((p) => -p.s.geo.lat);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((W - pad * 2) / Math.max(x1 - x0, 1e-6), (H - pad * 2) / Math.max(y1 - y0, 1e-6));
  const ox = (W - (x1 - x0) * scale) / 2; const oy = (H - (y1 - y0) * scale) / 2;
  pts.forEach((p, i) => { p.x = ox + (xs[i] - x0) * scale; p.y = oy + (ys[i] - y0) * scale; });
  // Nudge pins that sit on top of each other.
  for (let round = 0; round < 30; round++) {
    for (const a of pts) for (const b of pts) {
      if (a === b) continue;
      const dx = b.x - a.x; const dy = b.y - a.y; const d = Math.hypot(dx, dy) || 0.01;
      if (d < 30) { const m = (30 - d) / 2; b.x += (dx / d) * m; b.y += (dy / d) * m; a.x -= (dx / d) * m; a.y -= (dy / d) * m; }
    }
  }
  for (const p of pts) { p.x = Math.min(W - 18, Math.max(18, p.x)); p.y = Math.min(H - 18, Math.max(18, p.y)); }
  // Scale bar: a round number of km close to a fifth of the width.
  const kmPerPx = 111.32 / scale;
  const bar = [1, 2, 5, 10, 20, 50].reduce((best, v) => (Math.abs(v / kmPerPx - W / 5) < Math.abs(best / kmPerPx - W / 5) ? v : best), 1);
  const barPx = bar / kmPerPx;
  const label = `Schematic map of the ${r.title}: ${pts.map((p) => `${p.n}. ${p.s.name}`).join(', ')}.`;
  return `<figure class="rt-map">
<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
<defs><pattern id="g-${r.slug}" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0v32" fill="none" stroke="#00000010"/></pattern></defs>
<rect width="${W}" height="${H}" rx="16" fill="#f4efe3"/><rect width="${W}" height="${H}" rx="16" fill="url(#g-${r.slug})"/>
<polyline points="${pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-dasharray="7 6" stroke-linecap="round" stroke-linejoin="round"/>
${pts.map((p) => `<g class="rt-pin${p.s.featured ? ' is-featured' : ''}" data-pin="${esc(p.s.id)}"><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="14"/><text x="${p.x.toFixed(1)}" y="${(p.y + 5).toFixed(1)}" text-anchor="middle">${p.n}</text></g>`).join('\n')}
<g class="rt-north" transform="translate(${W - 30} 34)"><path d="M0-14 6 4 0 0-6 4z"/><text y="18" text-anchor="middle">N</text></g>
<g class="rt-scale" transform="translate(20 ${H - 22})"><path d="M0 0h${barPx.toFixed(1)}" /><text y="-6">${bar} km</text></g>
</svg>
<figcaption>Schematic map: stops in visiting order, not the road. ${missing.length ? `Not on the map yet: ${missing.map((s) => esc(s.name)).join(', ')}.` : ''} Use "Open in Google Maps" for directions.</figcaption>
</figure>`;
}

export function routePage(r, ctx) {
  const { site, root, esc, icon, frameHead, frameFoot, versions, routes, plainName } = ctx;
  const canonical = `${site.domain}/${r._url}`;
  const title = r.seoTitle || `${r.title} | ${site.siteName}`;
  const ogImage = `${site.domain}/${r._hero}`;
  const others = routes.filter((x) => x.slug !== r.slug);
  const gMaps = mapsUrl(r._stops, site);

  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'TouristTrip', '@id': `${canonical}#trip`, name: r.title, description: r.description, url: canonical, image: ogImage,
        ...(r.goodFor?.length ? { touristType: r.goodFor } : {}),
        itinerary: { '@id': `${canonical}#stops` },
        provider: { '@type': 'Organization', name: site.siteName, url: `${site.domain}/` },
      },
      {
        '@type': 'ItemList', '@id': `${canonical}#stops`, name: `Stops on the ${r.title}`, numberOfItems: r._stops.length, itemListOrder: 'https://schema.org/ItemListOrderAscending',
        itemListElement: r._stops.map((s, i) => ({
          '@type': 'ListItem', position: i + 1,
          item: {
            '@type': s.businessSlug ? 'LocalBusiness' : 'TouristAttraction', name: s.name,
            ...(s.note ? { description: s.note } : {}),
            address: { '@type': 'PostalAddress', addressLocality: s.town, addressRegion: site.region || 'Western Cape', addressCountry: 'ZA' },
            ...(s.geo ? { geo: { '@type': 'GeoCoordinates', latitude: s.geo.lat, longitude: s.geo.lng } } : {}),
            ...(s.address ? { address: { '@type': 'PostalAddress', streetAddress: s.address, addressLocality: s.town, addressRegion: site.region || 'Western Cape', addressCountry: 'ZA' } } : {}),
            url: s.businessSlug ? `${site.domain}/${s.businessSlug}/` : townPage(s) ? s.website : `${site.domain}/${placePath(s)}`,
          },
        })),
      },
    ],
  };

  const stops = r._stops.map((s, i) => {
    const sample = /^Sample Business/i.test(s.name);
    const name = esc(plainName(s.name));
    const href = esc(stopHref(s, root));
    const link = `<a href="${href}" data-route-stop="${esc(s.businessSlug || s.id)}">${name}</a>`;
    return `<li class="rt-stop${s.featured ? ' is-featured' : ''}" data-stop="${esc(s.id)}"${s.until ? ` data-featured-until="${s.until}"` : ''}>
<span class="rt-num" aria-hidden="true">${i + 1}</span>
<div class="rt-stop-body">
${s.suggestedTime ? `<p class="rt-time">${icon('clock')}<span>Suggested <time>${esc(s.suggestedTime)}</time></span></p>` : ''}
<h3>${link}${sample ? '<span class="sr"> (Sample Business)</span>' : ''}</h3>
${s.featured || sample ? `<p class="rt-labels">${s.featured ? `<span class="rt-featured">${icon('star')}Featured</span>` : ''}${sample ? '<span class="rt-sample">Sample Business</span>' : ''}</p>` : ''}
<p class="meta">${esc(s.type || 'Stop')} · ${esc(s.town)}</p>
${s.address ? `<p class="rt-addr">${icon('pin')}<span>${esc(s.address)}</span></p>` : ''}
${s.note ? `<p>${esc(s.note)}</p>` : ''}
<p class="rt-check">${s.days ? `<strong>${esc(s.days)}.</strong> ` : ''}Check times with the venue.</p>
<div class="actions"><button type="button" class="btn btn-add" data-add="${esc(s.id)}" aria-pressed="false">Add to my day</button><a class="btn btn-line" href="${href}" data-route-stop="${esc(s.businessSlug || s.id)}">View page</a></div>
</div>
${stopPhotoHtml(s, name, root)}
</li>`;
  }).join('\n');

  const tips = (r.tips || []).map((t) => `<aside class="rt-tip"><h2>${esc(t.title)}</h2><p>${esc(t.text)}</p>${(t.links || []).length ? `<ul>${t.links.map((l) => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a></li>`).join('')}</ul>` : ''}</aside>`).join('');
  const cross = (r.crossTown || []).map((x) => {
    const host = x.site.replace(/^https:\/\//, '').replace(/\/$/, '');
    const near = (site.nearby || []).find((n) => n.town === x.town || (n.domain || '').replace(/\/$/, '') === x.site.replace(/\/$/, ''));
    if (near) {
      const domain = (near.domain || x.site).replace(/\/$/, '');
      const folder = near.folder ? ` data-folder-href="${root}${esc(near.folder.replace(/\/?$/, '/'))}my-day/${planHash(r)}"` : '';
      return `<aside class="rt-cross"><h2>This route goes into ${esc(x.town)}</h2>
<p>${esc(near.siteName || x.town)} is built the same way as this site. Open the same plan there and keep adding stops.</p>
<p><a class="btn btn-line" href="${esc(domain)}/my-day/${planHash(r)}"${folder} data-cross-town>Open this plan on ${esc(near.siteName || x.town)}</a></p></aside>`;
    }
    return `<aside class="rt-cross"><h2>This route goes into ${esc(x.town)}</h2>
<p>${esc(x.town)} is getting its own site at ${esc(host)}, built the same way as this one. It is not live yet. Once it is, this link opens the same plan there.</p>
<p><a class="btn btn-line" href="${esc(x.site.replace(/\/$/, ''))}/my-day/${planHash(r)}" rel="noopener" data-cross-town>Open this plan on ${esc(host)} (coming soon)</a></p></aside>`;
  }).join('');

  const head = `<link rel="stylesheet" href="${root}assets/styles.css?v=${versions.site}">
<link rel="stylesheet" href="${root}assets/routes.css?v=${versions.routescss}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(site.siteName)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(r.description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(ogImage)}">
<meta property="og:image:width" content="1600">
<meta property="og:image:height" content="1000">
<meta property="og:image:alt" content="${esc(r.heroImage.alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(r.description)}">
<meta name="twitter:image" content="${esc(ogImage)}">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;

  const shareText = `${r.title}: ${canonical}`;
  const body = `<main id="main" class="rt" data-route="${r.slug}" data-canonical="${esc(canonical)}" data-title="${esc(r.title)}">
<div class="wrap"><p class="crumbs"><a href="${root}">Home</a> › <a href="${root}routes/">Routes</a></p></div>
<header class="rt-hero wrap">
<div class="rt-hero-text">
<p class="rt-kicker">Route · ${esc(site.town)}</p>
<h1>${esc(r.title)}</h1>
<p class="rt-intro">${esc(r.intro)}</p>
${r.sponsor && (!r.sponsor.until || r.sponsor.until >= site._today) ? `<aside class="rt-sponsor" aria-label="Route sponsor"><p class="rt-sponsor-tag">Route sponsor</p><a class="rt-sponsor-logo" href="${/^https:/.test(r.sponsor.href || '') ? esc(r.sponsor.href) : root + esc((r.sponsor.href || 'sponsor/').replace(/^\//, ''))}"><img src="${root}${esc(r.sponsor.logo.replace(/^\//, ''))}" alt="${esc(r.sponsor.name)} logo" width="160" height="50" loading="lazy"></a><p class="rt-sponsor-line">${esc(r.sponsor.line)}</p></aside>` : ''}
<ul class="rt-tags" aria-label="Good for">${(r.goodFor || []).map((g) => `<li>${esc(g)}</li>`).join('')}</ul>
<p class="rt-facts">${facts(r, esc)}</p>
</div>
<figure class="rt-hero-img"><img src="${root}${r._hero}" srcset="${root}${r._heroSmall} 800w, ${root}${r._hero} 1600w" sizes="(min-width: 900px) 50vw, 100vw" alt="${esc(r.heroImage.alt)}" width="1600" height="1000" fetchpriority="high">${r.heroImage.placeholder ? '' : r.heroImage.illustration ? `<figcaption>${ILLUS_TAG}</figcaption>` : r.heroImage.credit ? `<figcaption>${creditHtml({ credit: r.heroImage.credit, creditUrl: /^https:\/\//.test(r.heroImage.creditUrl || '') ? r.heroImage.creditUrl : '' }, esc)}</figcaption>` : ''}</figure>
</header>
<nav class="rt-actions wrap" aria-label="Route actions">
<button type="button" class="btn btn-gold" data-route-load="${r.slug}">Load this route</button>
<a class="btn btn-line" href="${esc(gMaps)}" target="_blank" rel="noopener" data-route-maps="${r.slug}">${icon('pin')} Open in Google Maps</a>
<button type="button" class="btn btn-line" data-route-share="${r.slug}">${icon('share')} Share route</button>
<button type="button" class="btn btn-add" data-route-book="${r.slug}">${icon('book')} Book my whole day</button>
</nav>
<div class="rt-body wrap">
<section class="rt-stops" aria-labelledby="h-stops"><h2 id="h-stops">The stops</h2>
<ol class="rt-list">
${stops}
</ol>
${r._stops.length > 10 ? '<p class="warning">This route has more than 10 stops. A Google Maps route takes at most 10, so only the first 10 open in Maps.</p>' : ''}
</section>
<aside class="rt-side">
${schematicMap(r, esc)}
${tips}
${cross}
</aside>
</div>
${others.length ? `<section class="wrap section" aria-labelledby="h-more"><div class="head"><h2 id="h-more">More routes</h2><a href="${root}routes/">All routes</a></div><div class="rt-grid">${others.map((x) => routeCard(x, root, { esc })).join('')}</div></section>` : ''}
${(r.sources || []).length ? `<div class="wrap rt-sources"><details><summary>Sources for this route</summary><ul>${r.sources.map((u) => `<li><a href="${esc(u)}" target="_blank" rel="noopener nofollow">${esc(u.replace(/^https?:\/\//, ''))}</a></li>`).join('')}</ul></details></div>` : ''}
<dialog class="rt-dialog" id="share-dialog" aria-labelledby="share-title">
<h2 id="share-title">Share this route</h2>
<div class="rt-dialog-actions">
<a class="btn btn-wa" href="https://wa.me/?text=${encodeURIComponent(shareText)}" target="_blank" rel="noopener" data-share-via="whatsapp">WhatsApp</a>
<a class="btn btn-line" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(canonical)}" target="_blank" rel="noopener" data-share-via="facebook">Facebook</a>
<button type="button" class="btn btn-line" data-copy-route>Copy link</button>
</div>
<p class="fine">${esc(canonical)}</p>
<form method="dialog"><button class="btn btn-line">Close</button></form>
</dialog>
</main>`;

  const scripts = `<script src="${root}assets/data.js?v=${versions.data}" defer></script>
<script src="${root}assets/track.js?v=${versions.track}" defer></script>
<script src="${root}assets/app.js?v=${versions.app}" defer></script>
<script src="${root}assets/routes.js?v=${versions.routesjs}" defer></script>`;
  return frameHead(site, { title, description: r.description, canonical, root, extraHead: head, bodyClass: 'route-page', current: '/routes/' }) + '\n' + body + '\n' + frameFoot(site, root, scripts);
}

export function routesIndex(routes, ctx) {
  const { site, root, esc, frameHead, frameFoot, versions } = ctx;
  const canonical = `${site.domain}/routes/`;
  const title = `Routes and day trips in ${site.town} | ${site.siteName}`;
  const description = `Ready-made days out in and around ${site.town}: ${routes.map((r) => r.title.toLowerCase()).join(', ')}. Load one into My Day and open it in Google Maps.`.slice(0, 300);
  const desc = description.length > 158 ? `${description.slice(0, 155).replace(/[\s,]+\S*$/, '')}…` : description;
  const ld = {
    '@context': 'https://schema.org', '@type': 'ItemList', name: `Routes in ${site.town}`, url: canonical, numberOfItems: routes.length,
    itemListElement: routes.map((r, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'TouristTrip', name: r.title, description: r.description, url: `${site.domain}/${r._url}`, image: `${site.domain}/${r._hero}` } })),
  };
  const head = `<link rel="stylesheet" href="${root}assets/styles.css?v=${versions.site}">
<link rel="stylesheet" href="${root}assets/routes.css?v=${versions.routescss}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(site.siteName)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonical)}">
${routes[0] ? `<meta property="og:image" content="${esc(`${site.domain}/${routes[0]._hero}`)}">\n` : ''}<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;
  const body = `<main id="main">
<section class="page-head"><div class="wrap"><h1>Routes around ${esc(site.town)}</h1><p>Ready-made days out. Load one into My Day, change it however you like, then open it in Google Maps or send it to your phone.</p></div></section>
<div class="wrap section"><div class="rt-grid">${routes.map((r, i) => routeCard(r, root, { esc, eager: i < 2 })).join('')}</div>
<p class="fine rt-note">Times are suggestions. Opening days and hours change, so check times with each venue before you go.</p></div>
</main>`;
  const scripts = `<script src="${root}assets/data.js?v=${versions.data}" defer></script>
<script src="${root}assets/track.js?v=${versions.track}" defer></script>
<script src="${root}assets/app.js?v=${versions.app}" defer></script>
<script src="${root}assets/routes.js?v=${versions.routesjs}" defer></script>`;
  return frameHead(site, { title, description: desc, canonical, root, extraHead: head, bodyClass: 'routes-index', current: '/routes/' }) + '\n' + body + '\n' + frameFoot(site, root, scripts);
}

// ---------------------------------------------------------------- stop pages (/places/<name>/)
// One page for every route stop that has no business page on a town site. Their own website is linked from here.
export function placeStops(routes) {
  const out = new Map();
  for (const r of routes) for (const s of r._stops) {
    if (s.businessSlug || townPage(s)) continue;
    const p = out.get(s.id) || { ...s, _routes: [] };
    for (const k of ['website', 'address', 'days', 'geo', 'note']) if (!p[k] && s[k]) p[k] = s[k];
    if (!p._photo?.src || p._photo.placeholder) p._photo = s._photo;
    p._routes.push(r);
    out.set(s.id, p);
  }
  return [...out.values()];
}
export function placePage(p, ctx) {
  const { site, root, esc, icon, frameHead, frameFoot, versions, plainName } = ctx;
  const name = plainName(p.name);
  const canonical = `${site.domain}/${placePath(p)}`;
  const title = `${name}, ${p.town} | ${site.siteName}`;
  const description = (p.note || `${p.type || 'Stop'} in ${p.town}, on the ${p._routes[0].title}.`).slice(0, 158);
  const photo = p._photo && !p._photo.placeholder ? p._photo : null;
  const img = photo ? `${root}${esc(photo.src)}` : `${root}assets/img/stops/${esc(p.id)}.svg`;
  const gMaps = `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: p.geo ? `${p.geo.lat},${p.geo.lng}` : `${name}, ${p.town}, ${site.region || 'Western Cape'}` })}`;
  const host = p.website ? p.website.replace(/^https:\/\/(www\.)?/, '').replace(/\/.*$/, '') : '';
  const ld = {
    '@context': 'https://schema.org', '@type': 'TouristAttraction', name, url: canonical, ...(p.note ? { description: p.note } : {}),
    address: { '@type': 'PostalAddress', ...(p.address ? { streetAddress: p.address } : {}), addressLocality: p.town, addressRegion: site.region || 'Western Cape', addressCountry: 'ZA' },
    ...(p.geo ? { geo: { '@type': 'GeoCoordinates', latitude: p.geo.lat, longitude: p.geo.lng } } : {}),
    ...(p.website ? { sameAs: [p.website] } : {}),
  };
  const head = `<link rel="stylesheet" href="${root}assets/styles.css?v=${versions.site}">
<link rel="stylesheet" href="${root}assets/routes.css?v=${versions.routescss}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(site.siteName)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;
  const body = `<main id="main">
<div class="wrap"><p class="crumbs"><a href="${root}">Home</a> › <a href="${root}routes/">Routes</a> › <a href="${root}${p._routes[0]._url}">${esc(p._routes[0].title)}</a></p></div>
<section class="wrap section pl-page">
<div class="pl-text">
<p class="eyebrow">${esc(p.type || 'Stop')} · ${esc(p.town)}</p>
<h1>${esc(name)}</h1>
${p.address ? `<p class="rt-addr">${icon('pin')}<span>${esc(p.address)}</span></p>` : ''}
${p.note ? `<p class="pl-note">${esc(p.note)}</p>` : ''}
<p class="rt-check">${p.days ? `<strong>${esc(p.days)}.</strong> ` : ''}Check times with the venue before you go.</p>
<div class="actions">
<button type="button" class="btn btn-add" data-add="${esc(p.id)}" aria-pressed="false">Add to my day</button>
${p.website ? `<a class="btn btn-gold" href="${esc(p.website)}" target="_blank" rel="noopener" data-stop-website="${esc(p.id)}">Visit their website<span class="sr"> (${esc(host)}, opens in a new tab)</span></a>` : ''}
<a class="btn btn-line" href="${esc(gMaps)}" target="_blank" rel="noopener">${icon('pin')} Open in Google Maps</a>
</div>
</div>
<figure class="pl-photo"><img src="${img}" alt="${photo?.alt ? esc(photo.alt) : ''}" width="800" height="600">${photo && (photo.credit || photo.illustration) ? `<figcaption>${photo.illustration ? '' : `Photo: ${photo.creditUrl ? `<a href="${esc(photo.creditUrl)}" target="_blank" rel="noopener">${esc(photo.credit)}</a>` : esc(photo.credit)}`}</figcaption>` : ''}</figure>
</section>
<section class="wrap section" aria-labelledby="h-on"><div class="head"><h2 id="h-on">On ${p._routes.length > 1 ? 'these routes' : 'this route'}</h2></div>
<div class="rt-grid">${p._routes.map((r) => routeCard(r, root, { esc })).join('')}</div></section>
</main>`;
  const scripts = `<script src="${root}assets/data.js?v=${versions.data}" defer></script>
<script src="${root}assets/track.js?v=${versions.track}" defer></script>
<script src="${root}assets/app.js?v=${versions.app}" defer></script>
<script src="${root}assets/routes.js?v=${versions.routesjs}" defer></script>`;
  return frameHead(site, { title, description, canonical, root, extraHead: head, bodyClass: 'place-page', current: '/routes/' }) + '\n' + body + '\n' + frameFoot(site, root, scripts);
}
