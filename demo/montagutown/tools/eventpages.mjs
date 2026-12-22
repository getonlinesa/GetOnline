// One page per event at events/<id>/ (weekly events: one page per series), with an .ics file beside it.
// Built by build.mjs from data/events.json after weekly events are expanded (pages.mjs expandEvents).
import { EVENT_TYPES, priceText, repeatText, whenText, eventArticle } from './pages.mjs';

const pad = (n) => String(n).padStart(2, '0');
const WEEKDAY_ICS = { sun: 'SU', mon: 'MO', tue: 'TU', wed: 'WE', thu: 'TH', fri: 'FR', sat: 'SA' };

// "Sample pub, Robertson" and "Platform 62, Ashton" stay as they are (an address with a comma already names its
// place); "Church Street" becomes "Church Street, Robertson".
export const whereText = (e, site) => (!e.address ? site.town : e.address.includes(',') || e.address.toLowerCase().includes(site.town.toLowerCase()) ? e.address : `${e.address}, ${site.town}`);

// South Africa has no daylight saving: local time is always UTC+2.
function utcStamp(date, time) {
  const [h, m] = time.split(':').map(Number);
  const x = new Date(Date.UTC(...date.split('-').map((v, i) => (i === 1 ? Number(v) - 1 : Number(v))), h - 2, m));
  return `${x.getUTCFullYear()}${pad(x.getUTCMonth() + 1)}${pad(x.getUTCDate())}T${pad(x.getUTCHours())}${pad(x.getUTCMinutes())}00Z`;
}
const dayStamp = (date) => date.replace(/-/g, '');
const nextDay = (date) => { const x = new Date(`${date}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
const plusTwoHours = (time) => { const [h, m] = time.split(':').map(Number); return `${pad(Math.min(h + 2, 23))}:${pad(h + 2 > 23 ? 59 : m)}`; };

// Start and end in calendar form: timed events in UTC, all-day events as dates (end is the day after).
function span(e) {
  if (e.time) return { start: utcStamp(e.date, e.time), end: utcStamp(e.endDate && e.endDate !== e.date ? e.endDate : e.date, e.endTime || plusTwoHours(e.time)), allDay: false };
  return { start: dayStamp(e.date), end: dayStamp(nextDay(e.endDate || e.date)), allDay: true };
}
const rrule = (e) => (e.repeat ? `FREQ=WEEKLY;BYDAY=${WEEKDAY_ICS[e.repeat.slice(7)]}${e.until ? `;UNTIL=${dayStamp(e.until)}T215959Z` : ''}` : '');

const icsText = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function fold(line) {
  const out = [];
  let rest = line;
  while (rest.length > 74) { out.push(rest.slice(0, 74)); rest = ` ${rest.slice(74)}`; }
  out.push(rest);
  return out.join('\r\n');
}

export function icsFile(e, { site, url, now }) {
  const s = span(e);
  const host = new URL(site.domain).host;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${site.siteName}//Events//EN`, 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:${e.series || e.id}@${host}`, `DTSTAMP:${now}`,
    s.allDay ? `DTSTART;VALUE=DATE:${s.start}` : `DTSTART:${s.start}`, s.allDay ? `DTEND;VALUE=DATE:${s.end}` : `DTEND:${s.end}`,
    ...(e.repeat ? [`RRULE:${rrule(e)}`] : []),
    `SUMMARY:${icsText(e.name)}`, `LOCATION:${icsText(whereText(e, site))}`,
    `DESCRIPTION:${icsText(`${e.blurb || ''}\n${url}`.trim())}`, `URL:${url}`, 'END:VEVENT', 'END:VCALENDAR'];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

export function googleCalendarUrl(e, { site, url }) {
  const s = span(e);
  const p = new URLSearchParams({ action: 'TEMPLATE', text: e.name, dates: `${s.start}/${s.end}`, details: `${e.blurb || ''}\n\n${url}`.trim(), location: whereText(e, site) });
  if (e.repeat) p.set('recur', `RRULE:${rrule(e)}`);
  return `https://calendar.google.com/calendar/render?${p}`;
}

function eventLd(e, { site, url, imageUrl }) {
  const iso = (date, time) => (time ? `${date}T${time}:00+02:00` : date);
  const ld = {
    '@context': 'https://schema.org', '@type': 'Event', name: e.name, url,
    startDate: iso(e.date, e.time), eventStatus: 'https://schema.org/EventScheduled', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: { '@type': 'Place', name: e.address || site.town, address: { '@type': 'PostalAddress', streetAddress: e.address || '', addressLocality: site.town, addressRegion: 'Western Cape', addressCountry: 'ZA' }, ...(e.geo ? { geo: { '@type': 'GeoCoordinates', latitude: e.geo.lat, longitude: e.geo.lng } } : {}) },
  };
  if (e.endDate || e.endTime) ld.endDate = iso(e.endDate || e.date, e.endTime);
  if (e.blurb) ld.description = e.blurb;
  if (imageUrl) ld.image = [imageUrl];
  const amount = e.free ? 0 : Number((/(\d+(?:[.,]\d{1,2})?)/.exec(String(e.price || '')) || [])[1]?.replace(',', '.'));
  if (e.free || Number.isFinite(amount)) ld.offers = { '@type': 'Offer', price: amount, priceCurrency: 'ZAR', url, availability: 'https://schema.org/InStock' };
  return ld;
}

const digits = (n) => String(n || '').replace(/\D/g, '');

// series: the occurrences of one event (one item, or several for a weekly event), sorted by date.
export function eventPage(series, { site, esc, frameHead, frameFoot, versions, allUpcoming }) {
  const root = '../../';
  const e = series[0];
  const id = e.series || e.id;
  const url = `${site.domain}/events/${id}/`;
  const type = e.category ? EVENT_TYPES[e.category] : '';
  const price = priceText(e);
  const where = whereText(e, site);
  const mapQ = e.geo ? `${e.geo.lat},${e.geo.lng}` : where;
  const img = e.image ? e.image.replace(/^\//, '') : '';
  const title = `${e.name} | Events in ${site.town} | ${site.siteName}`;
  const description = (e.blurb || `${e.name} in ${site.town}: ${e.repeat ? repeatText(e) : whenText(e)}.`).slice(0, 160);
  const shareText = `${e.name}, ${e.repeat ? repeatText(e) : whenText(e)}. ${url}`;
  const report = `https://wa.me/${site.whatsapp}?text=${encodeURIComponent(`Hello ${site.siteName}, something is wrong with the event "${e.name}" (${url}): `)}`;

  const when = e.repeat
    ? `<dd>${esc(repeatText(e))}<ul class="ev-dates">${series.slice(0, 4).map((o) => `<li data-end="${o.date}">${esc(whenText(o).split(',')[0])}</li>`).join('')}</ul></dd>`
    : `<dd>${esc(whenText(e))}</dd>`;
  const facts = [`<dt>When</dt>${when}`, `<dt>Where</dt><dd>${esc(where)}</dd>`, price ? `<dt>Price</dt><dd>${esc(price)}</dd>` : '', type ? `<dt>Type</dt><dd><a href="${root}events/?type=${e.category}">${esc(type)}</a></dd>` : ''].join('');

  const actions = [
    `<button type="button" class="btn btn-add " data-add="${esc(e.id)}" aria-pressed="false">Add to my day</button>`,
    `<a class="btn btn-gold" href="event.ics" download="${esc(id)}.ics">Add to calendar</a>`,
    `<a class="btn btn-line" href="${esc(googleCalendarUrl(e, { site, url }))}" target="_blank" rel="noopener">Google Calendar</a>`,
    `<a class="btn btn-wa" href="https://wa.me/?text=${encodeURIComponent(shareText)}" target="_blank" rel="noopener">Share on WhatsApp</a>`,
    e.phone ? `<a class="btn btn-line" href="tel:+${digits(e.phone).replace(/^0/, '27')}">Call ${esc(e.phone)}</a>` : '',
    `<a class="btn btn-line" href="https://www.google.com/maps/dir/?api=1&amp;destination=${encodeURIComponent(mapQ)}" target="_blank" rel="noopener">Directions</a>`,
    e.link ? `<a class="btn btn-line" href="${esc(e.link)}" target="_blank" rel="noopener">Event website</a>` : '',
  ].join('');

  // More this week: other events within 7 days of this one, one per series; topped up with the next ones after that.
  const weekEnd = (() => { const x = new Date(`${e.date}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 7); return x.toISOString().slice(0, 10); })();
  const seen = new Set([id]);
  const others = [];
  for (const o of [...allUpcoming.filter((o) => o.date >= e.date && o.date <= weekEnd), ...allUpcoming.filter((o) => o.date > weekEnd)]) {
    const s = o.series || o.id;
    if (seen.has(s)) continue;
    seen.add(s);
    others.push(o);
    if (others.length === 4) break;
  }

  const head = `<link rel="stylesheet" href="${root}assets/styles.css?v=${versions.site}">
<meta property="og:type" content="website"><meta property="og:site_name" content="${esc(site.siteName)}"><meta property="og:title" content="${esc(e.name)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(url)}">${img ? `<meta property="og:image" content="${esc(`${site.domain}/${img}`)}">` : ''}
<script type="application/ld+json">${JSON.stringify(eventLd(e, { site, url, imageUrl: img ? `${site.domain}/${img}` : '' })).replace(/</g, '\\u003c')}</script>`;

  const body = `<main id="main" class="ev-page">
<section class="page-head"><div class="wrap"><p class="crumbs"><a href="${root}events/">Events</a>${type ? ` › <a href="${root}events/?type=${e.category}">${esc(type)}</a>` : ''}</p><h1>${esc(e.name)}</h1>
<p class="tags">${type ? `<span class="tag">${esc(type)}</span>` : ''}${price ? `<span class="tag${e.free ? ' tag-free' : ''}">${esc(price)}</span>` : ''}${e.repeat ? `<span class="tag tag-repeat">${esc(repeatText(e).split(',')[0])}</span>` : ''}</p></div></section>
<section class="wrap section ev-cols">
<div class="ev-main">
${img ? `<img class="rounded" src="${root}${esc(img)}" alt="" width="800" height="600">` : ''}
<dl class="ev-facts">${facts}</dl>
${e.blurb ? `<p class="ev-blurb">${esc(e.blurb)}</p>` : ''}
${e.source ? `<p class="source">Imported from <a href="${/^https?:/.test(e.source.url) ? esc(e.source.url) : root + esc(e.source.url.replace(/^\//, ''))}" target="_blank" rel="noopener nofollow">${esc(e.source.name)}</a></p>` : ''}
<p class="fine report">Something wrong with this event? <a href="${esc(report)}" target="_blank" rel="noopener">Tell us on WhatsApp</a></p>
</div>
<aside class="panel ev-actions" aria-label="Event actions">${actions}</aside>
</section>
${others.length ? `<section class="section band"><div class="wrap"><div class="head"><h2>More this week in ${esc(site.town)}</h2><a href="${root}events/">Full calendar</a></div><div class="event-list two">${others.map((o) => eventArticle(o, root, 'h3', esc)).join('')}</div></div></section>` : ''}
<section class="wrap section"><div class="cta slim"><p><strong>Organising something in ${esc(site.town)}?</strong> Add your event for free.</p><a class="btn btn-gold" href="${root}events/#submit">Add your event</a></div></section>
</main>`;

  const scripts = `<script src="${root}assets/data.js?v=${versions.data}" defer></script>
<script src="${root}assets/app.js?v=${versions.app}" defer></script>`;
  return frameHead(site, { title, description, canonical: url, root, extraHead: head, bodyClass: 'event-page', current: '/events/' }) + '\n' + body + frameFoot(site, root, scripts);
}
