// Builds the free business pages and the routes for a Visit <Town> site from data/site.json,
// data/businesses/*.json and data/routes/*.json.
//
//   node tools/build.mjs          validate, then write every business page, the catalogue, the listing grids and sitemap.xml
//   node tools/build.mjs --check  validate only (exit code 1 on errors), write nothing
//
// No dependencies: plain Node 18+. See README-businesses.md.
import { readFile, writeFile, readdir, mkdir, stat, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stopArtSvg } from './stopart.mjs';
import { townLook } from './look.mjs';
import { validateEvents, catalogEntries, renderPages, expandEvents } from './pages.mjs';
import { eventPage, icsFile } from './eventpages.mjs';
import { validateRoute, prepareRoute, placeEntries, routesForBrowser, routeCard, routePage, routesIndex, placeStops, placePage, placePath } from './routes.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CHECK_ONLY = process.argv.includes('--check');
const GENERATOR = 'visit-town business build';
// Hand-made pages that link the shared CSS and JS; the build keeps their ?v= cache-busting numbers current.
const HAND_MADE = ['index.html', 'directory/index.html', 'events/index.html', 'things-to-do/index.html', 'my-day/index.html', 'advertise/index.html', 'sponsor/index.html'];
// Site pages that no business slug may use, on top of data/site.json "reservedSlugs".
const BUILT_IN_SLUGS = ['places', 'pet-friendly', 'list-your-business', 'terms', 'privacy', 'contact', 'map', 'manifest.webmanifest', 'sw.js'];

// ---------------------------------------------------------------- helpers
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const read = (p) => readFile(join(ROOT, p), 'utf8');
const hash = (s) => createHash('sha1').update(s).digest('hex').slice(0, 8);
const todaySA = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Johannesburg' });
const plainName = (name) => String(name).replace(/^Sample Business:\s*/i, '');
const digits = (n) => String(n || '').replace(/\D/g, '');
const prettyPhone = (n) => {
  const d = digits(n);
  if (d.startsWith('27') && d.length === 11) return `+27 ${d.slice(2, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
  return n;
};
const longDate = (v) => new Date(`${v}T00:00:00Z`).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const errors = [];
const warnings = [];
const fail = (file, msg) => errors.push(`${file}: ${msg}`);
const warn = (file, msg) => warnings.push(`${file}: ${msg}`);

// ---------------------------------------------------------------- design system
export const CATEGORIES = ['Eat', 'Stay', 'Shop', 'Do', 'Services', 'Events'];
export const STYLES = {
  rustic: { label: 'Rustic', use: 'Farms, farm stalls, wine estates, padstalle', palette: { primary: '#5a3d2b', accent: '#a3562a', background: '#f3ebdd', text: '#2a211a' }, fonts: { heading: 'Zilla Slab', body: 'Nunito Sans' }, hero: 'full' },
  elegant: { label: 'Elegant', use: 'Guesthouses, spas, fine dining, wedding venues', palette: { primary: '#3f4a3c', accent: '#a07d4a', background: '#f8f6f1', text: '#262626' }, fonts: { heading: 'Cormorant Garamond', body: 'Inter' }, hero: 'split' },
  bold: { label: 'Bold', use: 'Adventure, sport, tours, events, nightlife', palette: { primary: '#2f4a33', accent: '#d9a441', background: '#f5f2ea', text: '#1d2a1f' }, fonts: { heading: 'Anton', body: 'Barlow' }, hero: 'collage' },
  fresh: { label: 'Fresh', use: 'Cafés, bakeries, delis, boutiques', palette: { primary: '#7a2e1f', accent: '#e0a039', background: '#fffaf3', text: '#2a1f1a' }, fonts: { heading: 'Fraunces', body: 'DM Sans' }, hero: 'logo' },
  clean: { label: 'Clean', use: 'Trades and services: plumbers, mechanics, salons, printers, tour operators', palette: { primary: '#1f4e79', accent: '#2f855a', background: '#f7f9fb', text: '#1b2733' }, fonts: { heading: 'Manrope', body: 'Manrope' }, hero: 'split' },
  playful: { label: 'Playful', use: 'Family attractions, kids activities, markets, festivals', palette: { primary: '#7a1f3d', accent: '#2a7f8f', background: '#fff8ef', text: '#2a1e22' }, fonts: { heading: 'Baloo 2', body: 'Nunito' }, hero: 'collage' },
};
// When a business sets no theme at all: a style per category, with its own palette so it never looks bare.
export const CATEGORY_DEFAULTS = {
  Eat: { style: 'fresh', palette: { primary: '#7a2e1f', accent: '#e0a039', background: '#fffaf3', text: '#2a1f1a' } },
  Stay: { style: 'elegant', palette: { primary: '#3f4a3c', accent: '#a07d4a', background: '#f8f6f1', text: '#262626' } },
  Shop: { style: 'rustic', palette: { primary: '#4f3a5c', accent: '#b0663a', background: '#f5efe6', text: '#2a2230' } },
  Do: { style: 'bold', palette: { primary: '#2f4a33', accent: '#d9a441', background: '#f5f2ea', text: '#1d2a1f' } },
  Services: { style: 'clean', palette: { primary: '#1f4e79', accent: '#2f855a', background: '#f7f9fb', text: '#1b2733' } },
  Events: { style: 'playful', palette: { primary: '#7a1f3d', accent: '#2a7f8f', background: '#fff8ef', text: '#2a1e22' } },
};
export const HEROES = ['full', 'split', 'collage', 'logo'];
// Self-hosted Google Fonts (latin subset, OFL). Only the two a page uses are loaded.
export const FONTS = {
  'Zilla Slab': [['600', 'normal', 'zilla-slab-600.woff2'], ['700', 'normal', 'zilla-slab-700.woff2']],
  'Nunito Sans': [['400 700', 'normal', 'nunito-sans-400-700.woff2']],
  'Cormorant Garamond': [['500 600', 'normal', 'cormorant-garamond-500-600.woff2'], ['500', 'italic', 'cormorant-garamond-italic-500.woff2']],
  Inter: [['400 600', 'normal', 'inter-400-600.woff2']],
  Anton: [['400', 'normal', 'anton-400.woff2']],
  Barlow: [['400', 'normal', 'barlow-400.woff2'], ['600', 'normal', 'barlow-600.woff2'], ['800', 'normal', 'barlow-800.woff2']],
  Fraunces: [['600 800', 'normal', 'fraunces-600-800.woff2']],
  'DM Sans': [['400 700', 'normal', 'dm-sans-400-700.woff2']],
  Manrope: [['400 800', 'normal', 'manrope-400-600-800.woff2']],
  'Baloo 2': [['600 800', 'normal', 'baloo-2-600-800.woff2']],
  Nunito: [['400 700', 'normal', 'nunito-400-700.woff2']],
};
const FALLBACK = { serif: 'Georgia,"Times New Roman",serif', sans: 'system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif' };
const SERIFS = new Set(['Zilla Slab', 'Cormorant Garamond', 'Fraunces']);
const BOOKING_METHODS = ['whatsapp', 'email', 'external'];
const FIELD_TYPES = ['text', 'number', 'date', 'time', 'tel', 'email', 'textarea', 'select', 'checkboxes'];
const BOOKING_TYPES = { table: 'a table', room: 'a room', tickets: 'tickets', appointment: 'an appointment' };
const KNOWN_KEYS = new Set(['slug', 'name', 'category', 'tagline', 'about', 'services', 'photos', 'hours', 'phone', 'whatsapp', 'email', 'address', 'geo', 'website', 'booking', 'featured', 'theme', 'highlights', 'social', 'quote', 'menu', 'rooms', 'amenities', 'checkIn', 'checkOut', 'products', 'experiences', 'steps', 'lineup', 'gallery', 'schemaType', 'priceRange', 'pets', 'contactName', 'extra', 'intro', '$comment']);
const SCHEMA = { Eat: 'FoodEstablishment', Stay: 'LodgingBusiness', Shop: 'Store', Do: 'LocalBusiness', Services: 'LocalBusiness', Events: 'LocalBusiness' };
// Category sections: which list to show and how to head it.
const OFFER = {
  Eat: ['menu', 'On the menu'],
  Stay: ['rooms', 'Rooms'],
  Shop: ['products', 'From our shelves'],
  Do: ['experiences', 'Experiences'],
  Services: ['steps', 'How it works'],
  Events: ['lineup', 'Dates and line-up'],
};
const SERVICES_HEAD = { Eat: 'What we offer', Stay: 'Good to know', Shop: "What you'll find", Do: 'What we offer', Services: 'Services', Events: 'What to expect' };

// ---------------------------------------------------------------- colour contrast (WCAG)
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const bestOn = (bg, dark) => (contrast(bg, '#ffffff') >= contrast(bg, dark) ? '#ffffff' : dark);

// ---------------------------------------------------------------- opening hours
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const SCHEMA_DAYS = DAY_NAMES;
function parseDays(key) {
  const k = key.trim().toLowerCase();
  if (['daily', 'every day', 'mon-sun'].includes(k)) return [0, 1, 2, 3, 4, 5, 6];
  if (k === 'weekdays') return [0, 1, 2, 3, 4];
  if (k === 'weekends') return [5, 6];
  const idx = (d) => DAYS.findIndex((x) => x.toLowerCase() === d.slice(0, 3));
  const out = new Set();
  for (const part of k.split(',').map((p) => p.trim())) {
    const m = /^([a-z]{3})[a-z]*(?:\s*(?:-|–|to)\s*([a-z]{3})[a-z]*)?$/.exec(part);
    if (!m || idx(m[1]) < 0 || (m[2] && idx(m[2]) < 0)) return null;
    const a = idx(m[1]);
    const b = m[2] ? idx(m[2]) : a;
    for (let i = a; ; i = (i + 1) % 7) { out.add(i); if (i === b) break; }
  }
  return [...out];
}
// Opening hours as 7 lists of [open, close] (Monday first), or null when any line can't be read.
function weekHours(hours) {
  if (!hours) return null;
  const week = Array.from({ length: 7 }, () => null);
  for (const [k, v] of Object.entries(hours)) {
    const d = parseDays(k); const t = parseTimes(v);
    if (!d || !t) return null;
    for (const i of d) week[i] = t;
  }
  return week;
}
function parseTimes(value) {
  const v = String(value).trim().toLowerCase();
  if (v === 'closed') return [];
  if (['24 hours', 'open 24 hours', '00:00-24:00'].includes(v)) return [['00:00', '24:00']];
  const out = [];
  for (const part of v.split(',')) {
    const m = /^([01]\d|2[0-3]):([0-5]\d)\s*(?:-|–|to)\s*([01]\d|2[0-4]):([0-5]\d)$/.exec(part.trim());
    if (!m) return null;
    out.push([`${m[1]}:${m[2]}`, `${m[3]}:${m[4]}`]);
  }
  return out;
}
const dayLabel = (key, days) => {
  if (!days) return key;
  if (days.length === 7) return 'Every day';
  const k = key.trim();
  const m = /^([A-Za-z]{3})[a-z]*\s*(?:-|–|to)\s*([A-Za-z]{3})[a-z]*$/.exec(k);
  if (m) return `${DAY_NAMES[DAYS.findIndex((d) => d.toLowerCase() === m[1].toLowerCase())]} to ${DAY_NAMES[DAYS.findIndex((d) => d.toLowerCase() === m[2].toLowerCase())]}`;
  if (days.length === 1) return DAY_NAMES[days[0]];
  return k;
};

// ---------------------------------------------------------------- image sizes (for width/height attributes)
async function imageSize(file) {
  const buf = await readFile(file);
  const ext = extname(file).toLowerCase();
  if (ext === '.svg') {
    const vb = /viewBox="[\d.\s-]*?([\d.]+)\s+([\d.]+)"/.exec(buf.toString('utf8', 0, 500));
    return vb ? [Math.round(+vb[1]), Math.round(+vb[2])] : [800, 600];
  }
  if (ext === '.png') return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  if (ext === '.webp') {
    const type = buf.toString('ascii', 12, 16);
    if (type === 'VP8X') return [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)];
    if (type === 'VP8 ') return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
    if (type === 'VP8L') { const b = buf.readUInt32LE(21); return [1 + (b & 0x3fff), 1 + ((b >> 14) & 0x3fff)]; }
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    let i = 2;
    while (i < buf.length) {
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
      i += 2 + len;
    }
  }
  return [1600, 1000];
}

// ---------------------------------------------------------------- validation
function validate(b, file, site, existingDirs) {
  const where = `data/businesses/${file}`;
  for (const k of Object.keys(b)) if (!KNOWN_KEYS.has(k)) warn(where, `unknown field "${k}" (typo?). It is ignored.`);
  if (!b.name || typeof b.name !== 'string') fail(where, 'missing "name".');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(b.slug || '')) fail(where, `bad slug "${b.slug ?? ''}". Use lower-case letters, numbers and single hyphens, e.g. "sample-guesthouse".`);
  else if (`${b.slug}.json` !== file) fail(where, `the file name must match the slug: rename it to ${b.slug}.json.`);
  const reserved = [...site.reservedSlugs, ...BUILT_IN_SLUGS];
  if (reserved.includes(b.slug)) fail(where, `slug "${b.slug}" clashes with a site page or folder (${reserved.join(', ')}).`);
  else if (existingDirs.has(b.slug)) fail(where, `slug "${b.slug}" clashes with an existing folder that this build did not make. Choose another slug.`);
  if (!CATEGORIES.includes(b.category)) fail(where, `unknown category "${b.category ?? ''}". Use one of: ${CATEGORIES.join(', ')}.`);
  if (site.sampleMode && b.name && !/^Sample Business/i.test(b.name)) warn(where, 'sample mode is on but the name does not start with "Sample Business".');
  if (b.photos != null && !Array.isArray(b.photos)) fail(where, '"photos" must be a list.');
  for (const p of b.photos || []) if (!existsSync(join(ROOT, p))) fail(where, `photo not found: ${p}`);
  if (b.photos?.[0] && !/\.(jpe?g|png|webp)$/i.test(b.photos[0])) warn(where, 'the first photo is the WhatsApp and Facebook preview image; use a .webp, .jpg or .png for it.');
  if (!b.photos?.length) warn(where, 'no photos: the page uses a category placeholder.');
  for (const k of ['phone', 'whatsapp']) if (b[k] && !/^\+?[\d\s()-]{9,}$/.test(b[k])) fail(where, `"${k}" does not look like a phone number: ${b[k]}`);
  if (b.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email)) fail(where, `bad email: ${b.email}`);
  if (b.pets != null) {
    if (typeof b.pets !== 'object' || Array.isArray(b.pets)) fail(where, '"pets" must be an object, e.g. { "allowed": true, "dogs": true }.');
    else {
      if (typeof b.pets.allowed !== 'boolean') fail(where, '"pets.allowed" must be true or false.');
      const known = ['allowed', 'dogs', 'cats', 'enclosedYard', 'sizeLimit', 'maxPets', 'fee', 'notes', 'sample'];
      for (const k of Object.keys(b.pets)) if (!known.includes(k)) warn(where, `unknown field "pets.${k}" (typo?). It is ignored.`);
      if (b.category !== 'Stay') warn(where, '"pets" is only shown for Stay listings.');
    }
  }
  if (b.extra && !existsSync(join(ROOT, b.extra))) fail(where, `extra not found: ${b.extra}`);
  if (b.website && !/^https?:\/\//.test(b.website)) fail(where, '"website" must start with https://');
  if (b.geo && (typeof b.geo.lat !== 'number' || typeof b.geo.lng !== 'number')) fail(where, '"geo" needs numeric lat and lng.');
  if (b.hours) {
    for (const [k, v] of Object.entries(b.hours)) {
      if (!parseDays(k)) warn(where, `hours: "${k}" is not a day or range (e.g. "Mon-Fri", "Sat", "Daily"). It is shown but not used for "Open now".`);
      if (!parseTimes(v)) warn(where, `hours: "${v}" is not like "08:00-17:00" or "Closed". It is shown but not used for "Open now".`);
    }
  }
  if (b.booking) {
    const m = b.booking.methods || ['whatsapp'];
    for (const x of m) if (!BOOKING_METHODS.includes(x)) fail(where, `unknown booking method "${x}". Use: ${BOOKING_METHODS.join(', ')}.`);
    if (b.booking.type && !BOOKING_TYPES[b.booking.type]) fail(where, `unknown booking type "${b.booking.type}". Use: ${Object.keys(BOOKING_TYPES).join(', ')}.`);
    if (m.includes('external') && !/^https?:\/\//.test(b.booking.externalUrl || '')) fail(where, 'booking method "external" needs booking.externalUrl (https://...).');
    if (m.includes('whatsapp') && !b.whatsapp) warn(where, 'booking via WhatsApp needs a "whatsapp" number; the button is hidden.');
    if (m.includes('email') && !b.email) warn(where, 'booking by email needs an "email"; the option is hidden.');
    if (b.booking.fields !== undefined) {
      if (!Array.isArray(b.booking.fields) || !b.booking.fields.length) fail(where, 'booking.fields must be a list of fields (or leave it out for date, time and people).');
      const seen = new Set();
      for (const fl of b.booking.fields) {
        if (!fl || !/^[a-zA-Z][a-zA-Z0-9]*$/.test(fl.name || '')) fail(where, 'every booking.fields entry needs a "name" made of letters and digits, e.g. "childName".');
        if (seen.has(fl.name)) fail(where, `booking.fields: "${fl.name}" is used twice.`);
        seen.add(fl.name);
        if (['method', 'company', 'email'].includes(fl.name)) fail(where, `booking.fields: "${fl.name}" is kept for the form itself; pick another name.`);
        if (fl.name === 'name') continue;
        if (!FIELD_TYPES.includes(fl.type || 'text')) fail(where, `booking.fields "${fl.name}": unknown type "${fl.type}". Use: ${FIELD_TYPES.join(', ')}.`);
        if (!fl.label) fail(where, `booking.fields "${fl.name}" needs a "label".`);
        if (['select', 'checkboxes'].includes(fl.type) && !(Array.isArray(fl.options) && fl.options.length)) fail(where, `booking.fields "${fl.name}" needs "options".`);
      }
      for (const fl of b.booking.fields) if (fl.addsTo && !b.booking.fields.some((x) => x.name === fl.addsTo && x.type === 'select')) fail(where, `booking.fields "${fl.name}": addsTo must name a select field.`);
    }
  }
  if (b.intro !== undefined) {
    const it = b.intro;
    if (!it || typeof it !== 'object' || !it.headline) fail(where, 'intro needs at least a "headline" (see README).');
    if (it.points !== undefined && !Array.isArray(it.points)) fail(where, 'intro.points must be a list of short phrases.');
  }
  if (b.featured?.until && !/^\d{4}-\d{2}-\d{2}$/.test(b.featured.until)) fail(where, 'featured.until must be a date like 2027-03-31.');
  const t = b.theme || {};
  if (t.style && !STYLES[t.style]) fail(where, `unknown theme.style "${t.style}". Use one of: ${Object.keys(STYLES).join(', ')}.`);
  if (t.hero && !HEROES.includes(t.hero)) fail(where, `unknown theme.hero "${t.hero}". Use one of: ${HEROES.join(', ')}.`);
  for (const [k, v] of Object.entries(t.palette || {})) if (!/^#[0-9a-f]{6}$/i.test(v)) fail(where, `theme.palette.${k} must be a colour like #5b2333.`);
  for (const k of ['heading', 'body']) if (t.fonts?.[k] && !FONTS[t.fonts[k]]) fail(where, `font "${t.fonts[k]}" is not installed. Available: ${Object.keys(FONTS).join(', ')}.`);
  if (t.logo && !existsSync(join(ROOT, t.logo))) fail(where, `logo not found: ${t.logo}`);
  if (b.highlights && b.highlights.length > 3) warn(where, 'only the first 3 highlights are shown.');
}

// ---------------------------------------------------------------- theme resolution
function resolveTheme(b) {
  const t = b.theme || {};
  const cat = CATEGORY_DEFAULTS[b.category] || CATEGORY_DEFAULTS.Do;
  const style = t.style || cat.style;
  const base = STYLES[style];
  const palette = { ...(t.style ? base.palette : cat.palette), ...(t.palette || {}) };
  const fonts = { ...base.fonts, ...(t.fonts || {}) };
  const hero = t.hero || base.hero;
  return { style, palette, fonts, hero, logo: t.logo || null, logoSide: t.logoPlacement === 'side' && !!t.logo, defaulted: !b.theme };
}
function checkContrast(b, theme) {
  const where = `data/businesses/${b.slug}.json`;
  const { primary, accent, background, text } = theme.palette;
  const c = contrast(text, background);
  if (c < 4.5) warn(where, `text on background contrast is ${c.toFixed(2)}:1; WCAG AA needs 4.5:1.`);
  const p = Math.max(contrast(primary, '#ffffff'), contrast(primary, text));
  if (p < 4.5) warn(where, `primary colour ${primary} is too light or too dark for readable button text (${p.toFixed(2)}:1).`);
  if (contrast(primary, background) < 3) warn(where, `primary ${primary} is hard to see on the background (${contrast(primary, background).toFixed(2)}:1).`);
}

// ---------------------------------------------------------------- icons (inline SVG, 24px grid)
const ICON = {
  Eat: '<path d="M7 2v8a2 2 0 0 0 2 2v10M11 2v8a2 2 0 0 1-2 2M9 2v6M17 22V2c-2 1-3.5 4-3.5 8h3.5"/>',
  Stay: '<path d="M3 19V6M3 14h18v5M21 14v-3a3 3 0 0 0-3-3h-7v6M7 11.5a1.5 1.5 0 1 0 0-.01"/>',
  Shop: '<path d="M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2"/>',
  Do: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  Services: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>',
  Events: '<path d="M3 9a2 2 0 0 0 0 6v3h18v-3a2 2 0 0 0 0-6V6H3zM14 6v12"/>',
  whatsapp: '<path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8c-1-.4-1.8-1.2-2.2-2.2l.8-1-1-2z"/>',
  call: '<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2"/>',
  book: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M9 15l2 2 4-4"/>',
  online: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  web: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  pin: '<path d="M12 22s7-7.4 7-12a7 7 0 0 0-14 0c0 4.6 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  facebook: '<path d="M14 8h3V4h-3a4 4 0 0 0-4 4v3H7v4h3v7h4v-7h3l1-4h-4V8z"/>',
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".5"/>',
};
const icon = (name, cls = 'ic') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON[name]}</svg>`;

// ---------------------------------------------------------------- terms tick box (every form that sends details)
// Required: the form cannot be sent until it is ticked. app.js adds the date and time it was accepted.
export const termsBox = (root) => `<label class="check terms"><input type="checkbox" name="Terms accepted" value="Yes" required> <span>I accept the <a href="${root}terms/" target="_blank">Terms of use</a> and <a href="${root}privacy/" target="_blank">Privacy policy</a></span></label>`;
export const USE_LINE = 'We use these details only for this request and to show your listing or event. We do not sell your details.';

// ---------------------------------------------------------------- Google Analytics (GA4)
// Set site.json "analytics": { "ga4": "G-XXXXXXXXXX" } to load Google's tag on every page built through frameHead.
// Leave it out (or empty) and no Google script is added. The privacy page tells visitors about it.
// The tag is added from a small inline script so a device can opt out (see ?count=off below).
const gaHead = (site) => {
  const id = site.analytics && site.analytics.ga4;
  if (!id || !/^G-[A-Z0-9]{4,20}$/.test(id)) return '';
  // "Don't count this device": open any page with ?count=off once per device and town, and that browser is left
  // out of Google Analytics from then on (?count=on undoes it). Add &all=1 to step through all four town sites in one go.
  // For the owner and our own test visits.
  return `<script>(function(){var k='noCount',m='';try{var u=new URL(location.href),c=u.searchParams.get('count');
if(c==='off'){localStorage.setItem(k,'1');m='This device is no longer counted in the visitor stats.';}
if(c==='on'){localStorage.removeItem(k);m='This device is counted in the visitor stats again.';}
var T=['visitrobertson.co.za','montagutown.co.za','visitmcgregor.co.za','visitbonnievale.co.za'],i=T.indexOf(location.hostname.replace(/^www\./,''));if(c&&u.searchParams.get('all')==='1'&&i>-1&&i<T.length-1){location.replace('https://'+T[i+1]+'/?count='+c+'&all=1');return;}if(c&&u.searchParams.get('all')==='1')m=m.replace('This device','This device').replace('stats','stats of all four town sites');if(c){u.searchParams.delete('count');u.searchParams.delete('all');history.replaceState(null,'',u.pathname+u.search+u.hash);}
if(m)document.addEventListener('DOMContentLoaded',function(){var d=document.createElement('div');d.setAttribute('role','status');d.textContent=m;d.style.cssText='position:fixed;left:50%;top:1rem;transform:translateX(-50%);z-index:9999;background:#10243a;color:#fff;padding:.7rem 1rem;border-radius:.6rem;font:600 15px/1.3 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.25);max-width:90vw;text-align:center';document.body.appendChild(d);setTimeout(function(){d.remove();},6000);});
if(localStorage.getItem(k))return;}catch(e){}
var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id=${id}';document.head.appendChild(s);
window.dataLayer=window.dataLayer||[];window.gtag=function(){dataLayer.push(arguments);};gtag('js',new Date());gtag('config','${id}');})();</script>
`;
};

// ---------------------------------------------------------------- site frame (shared header and footer)
let footCurrent = '';
function frameHead(site, { title, description, canonical, root, extraHead = '', bodyClass = '', current = '/directory/', bodyAttrs = '' }) {
  footCurrent = current;
  return `<!doctype html>
<html lang="en-ZA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="${GENERATOR}">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${site.previewNoindex ? '<meta name="robots" content="noindex,nofollow">\n' : ''}<link rel="canonical" href="${esc(canonical)}">
<meta name="theme-color" content="${esc(site.themeColour)}">
<link rel="icon" href="${root}assets/img/favicon.svg" type="image/svg+xml">
<link rel="manifest" href="${root}manifest.webmanifest">
<link rel="apple-touch-icon" href="${root}assets/img/icon-180.png">
<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="${esc(site.siteName)}">
${gaHead(site)}${extraHead}
</head>
<body class="${bodyClass}" data-root="${root}"${bodyAttrs}>
<a class="skip" href="#main">Skip to content</a>
${site.sampleMode && site.previewBar !== false ? `<div class="preview-bar">${esc(site.previewBar || 'Preview: all listings, events and photos are SAMPLES')}</div>\n` : ''}<header class="site-header"><div class="wrap">
<a class="brand" href="${root}"><img src="${root}assets/img/favicon.svg" alt="" width="38" height="38"><span>${esc(site.siteName)}</span></a>
<a class="site-patron" href="${root}${site.sponsor.page.replace(/^\//, '')}"><small>Sponsored by</small><img src="${root}${site.sponsor.logo.replace(/^\//, '')}" alt="${esc(site.sponsor.name)}" width="104" height="32"></a>
${site.nearby?.length ? `<button type="button" class="town-btn" data-towns aria-haspopup="dialog" aria-controls="town-picker" aria-label="Choose a town"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.6"/></svg><span>Towns</span></button>` : ''}
<button type="button" class="menu-btn" aria-expanded="false" aria-controls="menu">Menu</button>
<nav id="menu" aria-label="Main">${site.nearby?.length ? '<button type="button" class="nav-towns" data-towns>Choose a town · Kies \'n dorp</button>' : ''}${site.nav.map((n) => `<a href="${root}${n.href.replace(/^\//, '')}"${n.href === current ? ' aria-current="page"' : ''}>${esc(n.label)}</a>`).join('')}</nav>
</div></header>
${townPicker(site, root)}`;
}

// The "Towns" pop-up: this town and its neighbours (data/site.json "nearby"), each opening that town's site.
// Links go to the neighbour's own domain; on the getonlinesa.co.za/demo/ previews app.js swaps in data-folder-href.
function townPicker(site, root) {
  if (!site.nearby?.length) return '';
  const towns = [{ town: site.town, siteName: site.siteName, here: true, href: root, icon: `${root}assets/img/favicon.svg` },
    ...site.nearby.map((t) => {
      const base = `${t.domain.replace(/\/?$/, '/')}`;
      const folder = t.folder ? `${root}${t.folder.replace(/\/?$/, '/')}` : '';
      return { town: t.town, siteName: t.siteName, href: base, folder, icon: `${base}assets/img/favicon.svg` };
    })].sort((a, b) => a.town.localeCompare(b.town));
  return `<dialog class="town-picker" id="town-picker" aria-labelledby="town-picker-h">
<div class="tp-head"><h2 id="town-picker-h">Choose a town <span lang="af">· Kies 'n dorp</span></h2><button type="button" class="tp-close" data-close-towns aria-label="Close">×</button></div>
<ul class="tp-list">${towns.map((t) => `<li><a href="${esc(t.href)}"${t.folder ? ` data-folder-href="${esc(t.folder)}"` : ''}${t.here ? ' aria-current="page"' : ''}><span class="tp-icon" aria-hidden="true">${esc(t.town[0])}<img src="${esc(t.icon)}"${t.folder ? ` data-folder-src="${esc(t.folder)}assets/img/favicon.svg"` : ''} alt="" width="40" height="40" loading="lazy" onerror="this.remove()"></span><span class="tp-name"><strong>${esc(t.town)}</strong><small>${t.here ? 'You are here · Jy is hier' : esc(t.siteName)}</small></span><span class="tp-go" aria-hidden="true">›</span></a></li>`).join('')}</ul>
<p class="tp-foot">Breede River valley, Western Cape</p>
</dialog>`;
}
function frameFoot(site, root, scripts) {
  const year = new Date().getFullYear();
  return `<footer class="site-footer"><div class="wrap">
<div class="footer-patron"><p>${esc(site.siteName)} is proudly supported by</p><a href="${root}${site.sponsor.page.replace(/^\//, '')}"><img src="${root}${site.sponsor.logo.replace(/^\//, '')}" alt="${esc(site.sponsor.name)}" width="200" height="62" loading="lazy"></a></div>
<div><h2>Newsletter</h2><form class="newsletter" data-form="newsletter" data-subject="Newsletter sign-up">
<label for="footer-email">Email address</label>
<div class="row"><input id="footer-email" name="Email" type="email" autocomplete="email" required placeholder="you@example.com"><button class="btn btn-gold">Sign up</button></div>
${termsBox(root)}
<p class="fine">Town news and events, with thanks to ${esc(site.sponsor.name)}. Unsubscribe any time.</p>
<p class="form-status" role="status"></p></form></div>
<div><h2>Explore</h2><ul>${site.nav.map((n) => `<li><a href="${root}${n.href.replace(/^\//, '')}">${esc(n.label)}</a></li>`).join('')}<li><a href="${root}${site.sponsor.page.replace(/^\//, '')}">Our sponsor</a></li><li><a href="${root}list-your-business/">List your business free</a></li></ul></div>
</div><p class="credit"><a href="${root}contact/">Contact</a> · <a href="${root}terms/">Terms of use</a> · <a href="${root}privacy/">Privacy policy</a><br>© ${year} ${esc(site.siteName)} · <a href="https://getonlinesa.co.za" target="_blank" rel="noopener">Website by Get Online SA</a></p></footer>
${footCurrent === '/events/' ? `<a class="event-float" href="${root}events/#submit"><span aria-hidden="true">+</span> Add your event</a>` : footCurrent === '/list-your-business/' ? '' : `<a class="event-float list-float" href="${root}list-your-business/">List your business free</a>`}
<a class="myday-float" href="${root}my-day/">My Day (<span data-count>0</span>)</a>
<div class="toast" role="status" aria-live="polite"></div>
${scripts}
</body>
</html>
`;
}

// ---------------------------------------------------------------- pet-friendly stays
const petFriendly = (b) => b.category === 'Stay' && b.pets?.allowed === true;
function petFacts(p) {
  const facts = [];
  if (p.dogs === true) facts.push('Dogs welcome');
  if (p.dogs === false) facts.push('No dogs');
  if (p.cats === true) facts.push('Cats welcome');
  if (p.cats === false) facts.push('No cats');
  if (p.enclosedYard === true) facts.push('Enclosed yard or garden');
  if (p.enclosedYard === false) facts.push('No enclosed yard');
  if (p.sizeLimit) facts.push(`Size: ${p.sizeLimit}`);
  if (Number.isInteger(p.maxPets)) facts.push(`Up to ${p.maxPets} ${p.maxPets === 1 ? 'pet' : 'pets'}`);
  if (p.fee) facts.push(`Pet fee: ${p.fee}`);
  return facts;
}
function petCard(b, root) {
  const facts = petFacts(b.pets);
  return card(b, root).replace('<div class="actions">', `<ul class="pet-facts" aria-label="Pet details">${facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>${b.pets.notes ? `<p class="pet-note">${esc(b.pets.notes)}</p>` : ''}<div class="actions">`);
}

// ---------------------------------------------------------------- listing cards (directory, home, planner, More in ...)
function card(b, root, { eager = false } = {}) {
  const img = b._cardImg;
  const search = [b.name, b.category, b.tagline, ...(b.services || []), petFriendly(b) ? 'pet-friendly pets dogs welcome' : ''].join(' ').toLowerCase();
  return `<article class="card${b._featured ? ' is-featured' : ''}" data-cat="${esc(b.category)}"${petFriendly(b) ? ' data-pets="1"' : ''} data-search="${esc(search)}"${b._featured && b.featured.until ? ` data-featured-until="${b.featured.until}"` : ''} data-name="${esc(plainName(b.name).toLowerCase())}"${/^Sample Business/i.test(b.name) ? ' data-sample="1"' : ''}>
${/^Sample Business/i.test(b.name) ? `<a class="card-img card-vacant" href="${root}list-your-business/"><img src="${root}${img.src}" alt="" width="${img.w}" height="${img.h}" ${eager ? '' : 'loading="lazy"'}><span class="vacant-tag">Add your business here</span></a>` : `<a class="card-img" href="${root}${b.slug}/" tabindex="-1" aria-hidden="true"><img src="${root}${img.src}" alt="" width="${img.w}" height="${img.h}" ${eager ? '' : 'loading="lazy"'}></a>`}
${b._featured ? '<span class="badge">Featured</span>' : ''}
<div class="card-body"><p class="cat">${esc(b.category)}${petFriendly(b) ? ' <span class="pet-tag">Pet-friendly</span>' : ''}</p><h3><a href="${root}${b.slug}/">${esc(b.name)}</a></h3><p>${esc(b.tagline || '')}</p>
<div class="actions"><a class="btn btn-line" href="${root}${b.slug}/">View page</a><button type="button" class="btn btn-add " data-add="${b.slug}" aria-pressed="false">Add to my day</button></div></div></article>`;
}

// ---------------------------------------------------------------- the business page
function fontFaces(fonts, root) {
  const fams = [...new Set([fonts.heading, fonts.body])];
  return fams.flatMap((f) => FONTS[f].map(([w, s, file]) => `@font-face{font-family:"${f}";font-style:${s};font-weight:${w};font-display:swap;src:url(${root}assets/fonts/${file}) format("woff2")}`)).join('\n');
}
const fontStack = (f) => `"${f}",${SERIFS.has(f) ? FALLBACK.serif : FALLBACK.sans}`;

function listItems(items, kind) {
  return items.map((it, i) => {
    if (typeof it === 'string') it = { name: it };
    return `<li class="bz-item"${kind === 'steps' ? ` data-step="${i + 1}"` : ''}>${it.date ? `<time datetime="${esc(it.date)}">${esc(longDate(it.date))}</time>` : ''}<div><h3>${esc(it.name)}</h3>${it.note ? `<p>${esc(it.note)}</p>` : ''}</div>${it.price ? `<span class="bz-price">${esc(it.price)}</span>` : ''}</li>`;
  }).join('');
}

function businessPage(b, ctx) {
  const { site, root, versions, all, events } = ctx;
  const th = b._theme;
  const pal = th.palette;
  const town = site.town;
  const canonical = `${site.domain}/${b.slug}/`;
  const title = `${b.name} – ${b.category} in ${town} | ${site.siteName}`;
  const firstSentence = (b.about || '').replace(/^Sample text\.\s*/, '').split(/(?<=\.)\s/)[0] || '';
  let description = [b.tagline, firstSentence].filter(Boolean).join(' ');
  if (!description) description = `${b.name}: ${b.category} in ${town}. Hours, contact details and directions.`;
  if (description.length > 158) description = `${description.slice(0, 155).replace(/\s+\S*$/, '')}…`;
  const photos = b._photos;
  const ogImage = photos[0] ? `${site.domain}/${photos[0].src}` : '';
  const wa = digits(b.whatsapp);
  const tel = b.phone ? `+${digits(b.phone)}` : '';
  const booking = b.booking ? { methods: b.booking.methods || ['whatsapp'], type: b.booking.type || 'appointment', ...b.booking } : null;
  const canWA = booking && booking.methods.includes('whatsapp') && wa;
  const canEmail = booking && booking.methods.includes('email') && b.email;
  const external = booking && booking.methods.includes('external') && booking.externalUrl ? (() => {
    if (!booking.referralCode) return booking.externalUrl;
    const u = new URL(booking.externalUrl);
    u.searchParams.set(booking.referralParam || 'ref', booking.referralCode);
    return u.href;
  })() : '';
  const website = b.website ? `${b.website}${b.website.includes('?') ? '&' : '?'}utm_source=${site.siteName.toLowerCase().replace(/[^a-z0-9]/g, '')}&utm_medium=listing` : '';
  const featured = b._featured;

  // --- JSON-LD (only the fields we have)
  const ld = { '@context': 'https://schema.org', '@type': b.schemaType || SCHEMA[b.category], name: b.name, url: canonical };
  if (description) ld.description = description;
  if (photos.length) ld.image = photos.map((p) => `${site.domain}/${p.src}`);
  if (b.address) ld.address = { '@type': 'PostalAddress', streetAddress: b.address, addressLocality: town, addressRegion: site.region || 'Western Cape', addressCountry: 'ZA' };
  if (b.geo) ld.geo = { '@type': 'GeoCoordinates', latitude: b.geo.lat, longitude: b.geo.lng };
  if (tel) ld.telephone = tel;
  if (b.email) ld.email = b.email;
  if (b.priceRange) ld.priceRange = b.priceRange;
  const sameAs = [b.website, b.social?.facebook, b.social?.instagram].filter(Boolean);
  if (sameAs.length) ld.sameAs = sameAs;
  const spec = Object.entries(b.hours || {}).map(([k, v]) => [parseDays(k), parseTimes(v)]).filter(([d, t]) => d && t && t.length)
    .flatMap(([d, t]) => t.map(([o, c]) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: d.map((i) => SCHEMA_DAYS[i]), opens: o, closes: c === '24:00' ? '23:59' : c })));
  if (spec.length) ld.openingHoursSpecification = spec;

  // --- opening hours (machine-readable copy for "Open now")
  const week = Array.from({ length: 7 }, () => null);
  let parseable = Boolean(b.hours);
  for (const [k, v] of Object.entries(b.hours || {})) {
    const d = parseDays(k); const t = parseTimes(v);
    if (!d || !t) { parseable = false; continue; }
    for (const i of d) week[i] = t;
  }
  const hoursRows = Object.entries(b.hours || {}).map(([k, v]) => {
    const d = parseDays(k);
    return `<tr${d ? ` data-days="${d.join(',')}"` : ''}><th scope="row">${esc(dayLabel(k, d))}</th><td>${esc(String(v).replace(/-/g, ' – '))}</td></tr>`;
  }).join('');

  // --- hero gallery (swipeable scroll-snap track; first image eager, rest lazy)
  const slides = photos.map((p, i) => `<figure class="bz-slide"><img src="${root}${p.src}"${p.srcset ? ` srcset="${p.srcset.split(', ').map((s) => root + s).join(', ')}" sizes="(min-width: 900px) 60vw, 100vw"` : ''} alt="${esc(`${b.name}, photo ${i + 1}`)}" width="${p.w}" height="${p.h}"${i ? ' loading="lazy" decoding="async"' : ' fetchpriority="high"'}></figure>`).join('');
  const gallery = photos.length ? `<div class="bz-gallery" id="photos" data-gallery>
<div class="bz-track" tabindex="0" role="region" aria-label="Photos of ${esc(b.name)}. Swipe or use the arrow keys.">${slides}</div>
${photos.length > 1 ? `<button type="button" class="bz-nav prev" data-go="-1" aria-label="Previous photo">‹</button><button type="button" class="bz-nav next" data-go="1" aria-label="Next photo">›</button>
<div class="bz-dots">${photos.map((_, i) => `<button type="button" data-dot="${i}" aria-label="Photo ${i + 1}"${i ? '' : ' aria-current="true"'}></button>`).join('')}</div>` : ''}
</div>` : '';
  const initials = plainName(b.name).split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  const logo = th.logo ? `<img class="bz-logo" src="${root}${th.logo.replace(/^\//, '')}" alt="${esc(plainName(b.name))} logo" width="120" height="120">` : `<span class="bz-logo bz-monogram" aria-hidden="true">${esc(initials)}</span>`;
  const highlights = (b.highlights || []).slice(0, 3);

  // --- action bar
  const actions = [];
  if (wa) actions.push(`<a class="bz-act act-wa" href="https://wa.me/${wa}" target="_blank" rel="noopener" data-track="whatsapp_click">${icon('whatsapp')}<span>WhatsApp</span></a>`);
  if (tel) actions.push(`<a class="bz-act act-call" href="tel:${tel}" data-track="call_click">${icon('call')}<span>Call</span></a>`);
  if (canWA || canEmail) actions.push(`<button type="button" class="bz-act act-book" data-open-book>${icon('book')}<span><span class="long">${canWA ? (external ? 'Request booking via WhatsApp' : 'Book via WhatsApp') : 'Request a booking'}</span><span class="short">${external ? 'Request booking' : 'Book'}</span></span></button>`);
  if (external) actions.push(`<a class="bz-act act-online" href="${esc(external)}" target="_blank" rel="noopener" data-track="booking_request" data-method="external">${icon('online')}<span>Book online</span></a>`);
  if (website) actions.push(`<a class="bz-act act-web" href="${esc(website)}" target="_blank" rel="noopener" data-track="website_click">${icon('web')}<span><span class="long">Visit our website</span><span class="short">Website</span></span></a>`);
  actions.push(`<button type="button" class="bz-act act-day" data-add="${b.slug}" data-on="Added ✓" data-off="Add to My Day" data-on-short="Added ✓" data-off-short="My Day" aria-pressed="false">${icon('add')}<span><span class="long" data-label>Add to My Day</span><span class="short" data-label-short>My Day</span></span></button>`);
  actions.push(`<button type="button" class="bz-act act-share" data-share>${icon('share')}<span>Share</span></button>`);

  // --- sections
  const [offerKey, offerHead] = OFFER[b.category];
  const offer = Array.isArray(b[offerKey]) && b[offerKey].length ? b[offerKey] : null;
  const sections = [];
  sections.push(`<section class="bz-sec bz-about reveal" id="about" aria-labelledby="h-about"><div class="bz-sec-in">
<h2 id="h-about">About ${esc(plainName(b.name))}</h2>
${b.quote || b.tagline ? `<blockquote class="bz-quote"><p>${esc(b.quote || b.tagline)}</p></blockquote>` : ''}
${b.about ? `<p class="bz-lede">${esc(b.about)}</p>` : '<p class="bz-lede">More about this business is coming soon.</p>'}
${website ? `<p><a class="bz-btn bz-btn-primary" href="${esc(website)}" target="_blank" rel="noopener" data-track="website_click">${icon('web')} Visit our website</a></p>` : ''}
</div></section>`);
  if (offer) sections.push(`<section class="bz-sec bz-offer bz-offer-${offerKey} reveal" aria-labelledby="h-offer"><div class="bz-sec-in">
<h2 id="h-offer">${offerHead}</h2><ul class="bz-list">${listItems(offer, offerKey)}</ul>
${b.category === 'Stay' && (b.checkIn || b.checkOut) ? `<p class="bz-times">${b.checkIn ? `Check-in from <strong>${esc(b.checkIn)}</strong>` : ''}${b.checkIn && b.checkOut ? ' · ' : ''}${b.checkOut ? `Check-out by <strong>${esc(b.checkOut)}</strong>` : ''}</p>` : ''}
${b.amenities?.length ? `<ul class="bz-chips" aria-label="Amenities">${b.amenities.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
</div></section>`);
  if (offerKey !== 'steps' && b.steps?.length) sections.push(`<section class="bz-sec bz-offer bz-offer-steps reveal" aria-labelledby="h-steps"><div class="bz-sec-in">
<h2 id="h-steps">How it works</h2><ul class="bz-list">${listItems(b.steps, 'steps')}</ul>
</div></section>`);
  if (b.category === 'Stay' && b.pets) sections.push(`<section class="bz-sec bz-pets reveal" id="pets" aria-labelledby="h-pets"><div class="bz-sec-in">
<h2 id="h-pets">${b.pets.allowed ? 'Pet-friendly stay' : 'Pets'}</h2>
${b.pets.allowed ? `<ul class="bz-ticks">${petFacts(b.pets).map((f) => `<li>${icon('check')}<span>${esc(f)}</span></li>`).join('')}</ul>` : '<p>Sorry, no pets at this stay.</p>'}
${b.pets.notes ? `<p class="bz-times">${esc(b.pets.notes)}</p>` : ''}
${b.pets.allowed ? `<p><a href="${root}pet-friendly/">More pet-friendly stays in ${esc(site.town)}</a></p>` : ''}
</div></section>`);
  if (b.services?.length) sections.push(`<section class="bz-sec bz-services reveal" aria-labelledby="h-services"><div class="bz-sec-in">
<h2 id="h-services">${SERVICES_HEAD[b.category]}</h2><ul class="bz-ticks">${b.services.map((s) => `<li>${icon('check')}<span>${esc(s)}</span></li>`).join('')}</ul>
</div></section>`);
  const info = [];
  if (b.hours) info.push(`<section class="bz-card bz-hours" aria-labelledby="h-hours"><h2 id="h-hours">${icon('clock')} Opening hours</h2>
${parseable ? `<p class="bz-open" data-open='${JSON.stringify(week)}' hidden></p>` : ''}
<table>${hoursRows}</table><p class="fine">Times are South African time.</p></section>`);
  const contactRows = [
    b.contactName && `<li><span class="bz-contact-person">${icon('person')}<span>${esc(b.contactName)}</span></span></li>`,
    tel && `<li><a href="tel:${tel}" data-track="call_click">${icon('call')}<span>${esc(prettyPhone(b.phone))}</span></a></li>`,
    wa && `<li><a href="https://wa.me/${wa}" target="_blank" rel="noopener" data-track="whatsapp_click">${icon('whatsapp')}<span>WhatsApp ${esc(prettyPhone(b.whatsapp))}</span></a></li>`,
    b.email && `<li><a href="mailto:${esc(b.email)}">${icon('mail')}<span>${esc(b.email)}</span></a></li>`,
    website && `<li><a href="${esc(website)}" target="_blank" rel="noopener" data-track="website_click">${icon('web')}<span>${esc(b.website.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</span></a></li>`,
    b.social?.facebook && `<li><a href="${esc(b.social.facebook)}" target="_blank" rel="noopener">${icon('facebook')}<span>Facebook</span></a></li>`,
    b.social?.instagram && `<li><a href="${esc(b.social.instagram)}" target="_blank" rel="noopener">${icon('instagram')}<span>Instagram</span></a></li>`,
  ].filter(Boolean);
  if (contactRows.length) info.push(`<section class="bz-card bz-contact" aria-labelledby="h-contact"><h2 id="h-contact">Contact</h2><ul class="bz-contact-list">${contactRows.join('')}</ul>${b.name.startsWith('Sample') ? '<p class="fine">Sample contact details.</p>' : ''}</section>`);
  if (info.length) sections.push(`<div class="bz-info reveal">${info.join('')}</div>`);
  if (b.address || b.geo) {
    const q = b.geo ? `${b.geo.lat},${b.geo.lng}` : `${b.address}, ${town}`;
    sections.push(`<section class="bz-sec bz-location reveal" aria-labelledby="h-loc"><div class="bz-sec-in">
<h2 id="h-loc">${icon('pin')} Find us</h2>
${b.address ? `<p class="bz-address">${esc(b.address)}</p>` : ''}
<div class="bz-map"><iframe title="Map showing ${esc(b.name)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="https://maps.google.com/maps?q=${encodeURIComponent(q)}&amp;z=15&amp;output=embed"></iframe></div>
<p><a class="bz-btn bz-btn-line" href="https://www.google.com/maps/dir/?api=1&amp;destination=${encodeURIComponent(q)}" target="_blank" rel="noopener">${icon('pin')} Get directions</a></p>
</div></section>`);
  }

  // --- booking dialog
  // booking.fields: the listing's own questions in place of date, time and people (see README).
  function bookingFields(fields) {
    const a = (fl, k, attr = k) => (fl[k] !== undefined && fl[k] !== '' ? ` ${attr}="${esc(fl[k])}"` : '');
    const msg = (fl) => ` data-msg="${esc(fl.msg || String(fl.label).replace(/[?*:\s]+$/, ''))}"`;
    const one = (fl) => {
      if (fl.name === 'name') return `<label>${esc(fl.label || 'Your name')} *<input type="text" name="name" autocomplete="name" required maxlength="80"></label>`;
      const type = fl.type || 'text';
      const req = fl.required ? ' required' : '';
      const star = fl.required ? ' *' : '';
      if (type === 'checkboxes') return `<fieldset class="bz-checks bz-wide" data-field="${esc(fl.name)}"${msg(fl)}><legend>${esc(fl.label)}${star}</legend>${fl.options.map((o) => `<label><input type="checkbox" name="${esc(fl.name)}" value="${esc(o)}"> ${esc(o)}</label>`).join('')}</fieldset>`;
      const wide = fl.wide || type === 'textarea' ? ' class="bz-wide"' : '';
      const data = ` data-field="${esc(fl.name)}"${msg(fl)}${fl.addsTo ? ` data-adds-to="${esc(fl.addsTo)}"` : ''}${fl.other ? ` data-other="${esc(fl.other)}"` : ''}`;
      let input;
      if (type === 'select') input = `<select name="${esc(fl.name)}"${req}${data}><option value="">${esc(fl.placeholder || 'Choose one')}</option>${fl.options.map((o) => `<option>${esc(o)}</option>`).join('')}</select>`;
      else if (type === 'textarea') input = `<textarea name="${esc(fl.name)}" rows="3" maxlength="600"${a(fl, 'placeholder')}${req}${data}></textarea>`;
      else {
        const extra = type === 'number' ? ' inputmode="numeric"' : type === 'tel' ? ' inputmode="tel" autocomplete="tel"' : type === 'email' ? ' autocomplete="email"' : '';
        input = `<input type="${type}" name="${esc(fl.name)}"${type === 'text' || type === 'tel' || type === 'email' ? ' maxlength="120"' : ''}${a(fl, 'placeholder')}${a(fl, 'min')}${a(fl, 'max')}${extra}${req}${data}>`;
      }
      return `<label${wide}>${esc(fl.label)}${star}${input}</label>`;
    };
    const list = fields.some((fl) => fl.name === 'name') ? fields : [...fields, { name: 'name' }];
    return `<div class="bz-fields">\n${list.map(one).join('\n')}\n</div>`;
  }
  const what = BOOKING_TYPES[booking?.type] || 'an appointment';
  const bookDialog = canWA || canEmail ? `<dialog class="bz-dialog" id="book-dialog" aria-labelledby="book-title">
<form class="bz-book" data-book data-type="${esc(booking.type)}" data-what="${esc(what)}" data-site="${esc(site.siteName)}"${booking.fields ? ` data-custom data-ask="${esc(booking.ask || `I'd like to ask about ${what}.`)}"` : ''}${canWA ? ` data-wa="${wa}"` : ''}${canEmail ? ' data-email="1"' : ''}>
<h2 id="book-title">${esc(booking.title || `Book ${what}`)}</h2>
<p class="fine">${canWA ? `Fill this in and we'll open WhatsApp with your message ready. Press send and ${esc(plainName(b.name))} confirms with you directly.` : `${esc(plainName(b.name))} confirms with you directly.`}</p>
${booking.fields ? bookingFields(booking.fields) : `<div class="bz-fields">
<label>Date<input type="date" name="date" required></label>
<label>${booking.type === 'room' ? 'Arrival time' : 'Time'}<input type="time" name="time" required></label>
<label>Number of people<input type="number" name="people" min="1" max="99" value="2" required inputmode="numeric"></label>
<label>Your name<input type="text" name="name" autocomplete="name" required maxlength="80"></label>
</div>`}
${canWA && canEmail ? `<fieldset class="bz-method"><legend>Send my request by</legend><label><input type="radio" name="method" value="whatsapp" checked> WhatsApp</label><label><input type="radio" name="method" value="email"> Email</label></fieldset>` : `<input type="hidden" name="method" value="${canWA ? 'whatsapp' : 'email'}">`}
${canEmail ? `<div class="bz-email-only"${canWA ? ' hidden' : ''}>
<label>Your email<input type="email" name="email" autocomplete="email" maxlength="120"></label>
<label class="hp" aria-hidden="true">Leave this empty<input type="text" name="company" tabindex="-1" autocomplete="off"></label>
${site.endpoints.turnstileSiteKey ? `<div class="cf-turnstile" data-sitekey="${esc(site.endpoints.turnstileSiteKey)}"></div>` : ''}
${site.endpoints.booking ? '' : '<p class="bz-todo">Preview: email requests are not connected yet (needs the booking endpoint and Cloudflare Turnstile key in data/site.json). Nothing is sent.</p>'}
</div>` : ''}
${termsBox(root)}
<p class="fine">${USE_LINE}</p>
<div class="bz-dialog-actions"><button type="submit" class="bz-btn bz-btn-primary" data-submit>${canWA ? `${icon('whatsapp')} Open WhatsApp` : 'Send request'}</button><button type="button" class="bz-btn bz-btn-line" data-close>Cancel</button></div>
<p class="form-status" role="status" aria-live="polite"></p>
${external ? `<p class="fine">Prefer to book online? <a href="${esc(external)}" target="_blank" rel="noopener" data-track="booking_request" data-method="external">Book online</a></p>` : ''}
</form></dialog>` : '';

  const shareDialog = `<dialog class="bz-dialog bz-share" id="share-dialog" aria-labelledby="share-title">
<h2 id="share-title">Share ${esc(plainName(b.name))}</h2>
<div class="bz-share-list">
<a class="bz-btn bz-btn-wa" href="https://wa.me/?text=${encodeURIComponent(`${b.name}: ${canonical}`)}" target="_blank" rel="noopener" data-share-via="whatsapp">${icon('whatsapp')} WhatsApp</a>
<a class="bz-btn bz-btn-fb" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(canonical)}" target="_blank" rel="noopener" data-share-via="facebook">${icon('facebook')} Facebook</a>
<button type="button" class="bz-btn bz-btn-line" data-copy>${icon('share')} Copy link</button>
</div>
<p class="fine bz-share-url">${esc(canonical)}</p>
<button type="button" class="bz-btn bz-btn-line" data-close>Close</button>
</dialog>`;

  // --- More in <town>
  const others = all.filter((x) => x.slug !== b.slug);
  const pick = [
    ...others.filter((x) => x._featured),
    ...others.filter((x) => !x._featured && x.category === b.category),
    ...others.filter((x) => !x._featured && x.category !== b.category),
  ].slice(0, 4);
  const evs = events.filter((e, i, all) => all.findIndex((x) => x.url === e.url) === i).slice(0, 8).map((e) => {
    const d = new Date(`${e.date}T00:00:00Z`);
    return `<article class="event" data-end="${e.endDate || e.date}">
<div class="date" aria-hidden="true"><strong>${d.getUTCDate()}</strong><span>${d.toLocaleDateString('en-ZA', { month: 'short', timeZone: 'UTC' })}</span><small>${d.getUTCFullYear()}</small></div>
<div class="event-body"><h3>${esc(e.name)}</h3><p class="meta">${esc(e.when || '')} · ${esc(e.address || '')}</p>
<div class="actions"><button type="button" class="btn btn-add " data-add="${esc(e.id)}" aria-pressed="false">Add to my day</button><a class="btn btn-line" href="${root}${esc(e.url)}">Details</a></div></div></article>`;
  }).join('');

  const head = `<link rel="preload" href="${root}assets/fonts/${FONTS[th.fonts.heading][0][2]}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${root}assets/styles.css?v=${versions.site}">
<link rel="stylesheet" href="${root}assets/biz/base.css?v=${versions.base}">
<link rel="stylesheet" href="${root}assets/biz/style-${th.style}.css?v=${versions[th.style]}">
<style>
${fontFaces(th.fonts, root)}
.bz,.bz-dialog{--p:${pal.primary};--a:${pal.accent};--bg:${pal.background};--tx:${pal.text};--on-p:${bestOn(pal.primary, pal.text)};--on-a:${bestOn(pal.accent, pal.text)};--fh:${fontStack(th.fonts.heading)};--fb:${fontStack(th.fonts.body)}}
</style>
<meta property="og:type" content="business.business">
<meta property="og:site_name" content="${esc(site.siteName)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
${ogImage ? `<meta property="og:image" content="${esc(ogImage)}">\n<meta property="og:image:width" content="${photos[0].w}">\n<meta property="og:image:height" content="${photos[0].h}">\n<meta property="og:image:alt" content="${esc(b.name)}">\n` : ''}${b.geo ? `<meta property="place:location:latitude" content="${b.geo.lat}">\n<meta property="place:location:longitude" content="${b.geo.lng}">\n` : ''}<meta name="twitter:card" content="${ogImage ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
${ogImage ? `<meta name="twitter:image" content="${esc(ogImage)}">\n` : ''}<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;

  const intro = b.intro || null;
  const body = `<main id="main">
<div class="bz bz--${th.style} hero--${th.hero}${featured ? ' is-featured' : ''}" data-slug="${b.slug}" data-canonical="${esc(canonical)}" data-name="${esc(b.name)}">
<p class="crumbs bz-crumbs"><a href="${root}directory/">Directory</a> › <a href="${root}directory/?cat=${encodeURIComponent(b.category)}">${esc(b.category)}</a></p>
<header class="bz-hero${th.logoSide ? ' has-side-logo' : ''}${intro ? ' has-intro' : ''}">
<div class="bz-hero-text">
${th.logoSide ? '' : logo}
<p class="bz-cat">${icon(b.category)}<span>${esc(b.category)} · ${esc(town)}</span></p>
${site.sampleMode && /^Sample Business/i.test(b.name) ? '<p class="bz-sample">Sample Business</p>' : ''}
${intro ? `${intro.eyebrow ? `<p class="bz-eyebrow">${esc(intro.eyebrow)}</p>` : ''}
<h1><span class="bz-h1-name">${esc(plainName(b.name))}</span> <span class="bz-headline">${esc(intro.headline)}${intro.accent ? ` <em>${esc(intro.accent)}</em>` : ''}</span></h1>
${intro.text ? `<p class="bz-lead">${esc(intro.text)}</p>` : ''}
<div class="bz-intro-cta">${canWA || canEmail ? `<button type="button" class="bz-btn bz-btn-primary" data-open-book>${esc(intro.quoteButton || 'Get a quote')}</button>` : wa ? `<a class="bz-btn bz-btn-primary" href="https://wa.me/${wa}" target="_blank" rel="noopener" data-track="whatsapp_click">${esc(intro.quoteButton || 'Get a quote')}</a>` : ''}${photos.length ? `<a class="bz-btn bz-btn-line" href="#photos">${esc(intro.workButton || 'See our work')}</a>` : ''}</div>
${intro.points?.length ? `<ul class="bz-points">${intro.points.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}` : `<h1>${esc(plainName(b.name))}${/^Sample Business/i.test(b.name) ? '<span class="sr"> (Sample Business)</span>' : ''}</h1>
${b.tagline ? `<p class="bz-tagline">${esc(b.tagline)}</p>` : ''}`}
${featured ? `<p class="bz-badge"${b.featured.until ? ` data-featured-until="${b.featured.until}"` : ''}>${icon('star')}<span>Featured in ${esc(town)}</span></p>` : ''}
${(ctx.routesOf.get(b.slug) || []).map((r) => `<p class="bz-route">${icon('pin')}<span>Part of the <a href="${root}${r._url}">${esc(r.title)}</a></span></p>`).join('')}
${highlights.length && !intro?.points?.length ? `<ul class="bz-highlights">${highlights.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
</div>
${th.logoSide ? `<figure class="bz-hero-logo${intro ? ' is-card' : ''}"><img src="${root}${th.logo.replace(/^\//, '')}" alt="${esc(plainName(b.name))} logo" width="${intro ? 600 : 260}" height="${intro ? 600 : 260}"${intro ? ' fetchpriority="high"' : ''}></figure>` : ''}
${gallery}
</header>
${b.extra ? readFileSync(join(ROOT, b.extra), 'utf8') : ''}<nav class="bz-actions" aria-label="Quick actions"><div class="bz-actions-in">${actions.join('')}</div></nav>
<div class="bz-body">
${sections.join('\n')}
</div>
</div>
<section class="more-in wrap section" aria-labelledby="h-more"><div class="head"><h2 id="h-more">More in ${esc(town)}</h2><a href="${root}directory/">All listings</a></div>
<div class="grid grid-4" data-featured-sort>${pick.map((x) => card(x, root)).join('')}</div>
${evs ? `<h3 class="more-events">Coming up</h3><div class="event-list two" data-limit="2">${evs}</div><p class="empty" hidden>No upcoming events listed yet. <a href="${root}events/">See the calendar</a>.</p>` : ''}
</section>
<p class="wrap fine report">Something wrong on this page? <a href="https://wa.me/${site.whatsapp}?text=${encodeURIComponent(`Hello ${site.siteName}, something is wrong on the page for ${plainName(b.name)} (${canonical}): `)}" target="_blank" rel="noopener">Tell us on WhatsApp</a></p>
<aside class="upsell wrap" aria-label="Get Online SA"><p><strong>${esc(site.upsell.text.split('?')[0])}?</strong> ${esc(site.upsell.text.split('?').slice(1).join('?').trim())}</p><a class="btn btn-gold" href="${esc(site.upsell.url)}" target="_blank" rel="noopener">Talk to Get Online SA</a></aside>
${bookDialog}
${shareDialog}
<dialog class="lightbox"><img alt=""><form method="dialog"><button class="btn btn-light">Close</button></form></dialog>
</main>`;

  const scripts = `<script src="${root}assets/data.js?v=${versions.data}" defer></script>
<script src="${root}assets/track.js?v=${versions.track}" defer></script>
<script src="${root}assets/app.js?v=${versions.app}" defer></script>
<script src="${root}assets/biz/business.js?v=${versions.bizjs}" defer></script>`;

  return frameHead(site, { title, description, canonical, root, extraHead: head, bodyClass: `biz-page style-${th.style}` }) + '\n' + body + '\n' + frameFoot(site, root, scripts);
}

// ---------------------------------------------------------------- main
async function main() {
  const site = JSON.parse(await read('data/site.json'));
  const look = townLook(site);
  Object.assign(site, { palette: look.palette, logo: look.logo, themeColour: look.themeColour });
  const files = (await readdir(join(ROOT, 'data/businesses'))).filter((f) => f.endsWith('.json')).sort();
  const readJson = async (p, fallback) => (existsSync(join(ROOT, p)) ? JSON.parse(await read(p)) : fallback);
  const eventData = await readJson('data/events.json', []);
  const placeData = await readJson('data/places.json', []);

  // Folders that are not ours: business slugs must not clash with them.
  const existingDirs = new Set();
  for (const e of await readdir(ROOT, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const idx = join(ROOT, e.name, 'index.html');
    const ours = existsSync(idx) && (await readFile(idx, 'utf8')).includes(`content="${GENERATOR}"`);
    if (!ours) existingDirs.add(e.name);
  }
  // The original hand-made sample pages may be replaced by this build.
  for (const f of files) { const s = f.replace(/\.json$/, ''); if (s.startsWith('sample-business-')) existingDirs.delete(s); }

  const today = todaySA();
  const businesses = [];
  for (const f of files) {
    let b;
    try { b = JSON.parse(await read(`data/businesses/${f}`)); } catch (e) { fail(`data/businesses/${f}`, `not valid JSON: ${e.message}`); continue; }
    validate(b, f, site, existingDirs);
    businesses.push(b);
  }
  const slugs = businesses.map((b) => b.slug);
  for (const s of slugs) if (slugs.indexOf(s) !== slugs.lastIndexOf(s)) fail('data/businesses', `slug "${s}" is used twice.`);

  // --- routes
  site._root = ROOT;
  site._today = today;
  const routeFiles = existsSync(join(ROOT, 'data/routes')) ? (await readdir(join(ROOT, 'data/routes'))).filter((f) => f.endsWith('.json')).sort() : [];
  const rawRoutes = [];
  for (const f of routeFiles) {
    let r;
    try { r = JSON.parse(await read(`data/routes/${f}`)); } catch (e) { fail(`data/routes/${f}`, `not valid JSON: ${e.message}`); continue; }
    validateRoute(r, f, { site, businesses: new Set(slugs), fail, warn });
    rawRoutes.push(r);
  }
  validateEvents(eventData, placeData, site, { fail, warn });
  if (errors.length) return report(1);
  const expandedEvents = expandEvents(eventData, today);

  for (const b of businesses) {
    b._theme = resolveTheme(b);
    checkContrast(b, b._theme);
    b._featured = Boolean(b.featured?.active) && (!b.featured.until || b.featured.until >= today);
    b._photos = [];
    for (const p of b.photos || []) {
      const rel = p.replace(/^\//, '');
      const [w, h] = await imageSize(join(ROOT, rel));
      const small = rel.replace(/\.webp$/, '-800.webp');
      const srcset = rel.endsWith('.webp') && existsSync(join(ROOT, small)) ? `${small} 800w, ${rel} ${w}w` : '';
      b._photos.push({ src: rel, w, h, srcset, placeholder: /placeholder|\/assets\/img\//.test(p) });
    }
    if (!b._photos.length) b._photos.push({ src: `assets/img/${{ Eat: 'food-1', Stay: 'stay-1', Shop: 'shop-1', Do: 'vineyard-1', Services: 'service-1', Events: 'event-1' }[b.category]}.svg`, w: 800, h: 600, placeholder: true });
    const first = b._photos[0];
    b._cardImg = first.srcset ? { src: first.src.replace(/\.webp$/, '-800.webp'), w: 800, h: Math.round(800 * first.h / first.w) } : { src: first.src, w: first.w, h: first.h };
  }
  const byName = (a, b) => plainName(a.name).localeCompare(plainName(b.name));
  // Featured first, then real listings ahead of "Sample Business" placeholders, each by name.
  const isSample = (b) => /^Sample Business/i.test(b.name);
  const sorted = [...businesses.filter((b) => b._featured).sort(byName), ...businesses.filter((b) => !b._featured && !isSample(b)).sort(byName), ...businesses.filter((b) => !b._featured && isSample(b)).sort(byName)];
  const eventCatalog = catalogEntries(expandedEvents, placeData, site);
  const events = Object.entries(eventCatalog).filter(([, c]) => c.type === 'Event' && (c.endDate || c.date) >= today).map(([id, c]) => ({ id, ...c })).sort((a, b) => a.date.localeCompare(b.date));

  const businessBySlug = new Map(businesses.map((b) => [b.slug, b]));
  const order = site.routes?.order || [];
  const routes = rawRoutes.map((r) => prepareRoute(r, { site, businessBySlug }))
    .sort((a, b) => ((order.indexOf(a.slug) + 1 || 99) - (order.indexOf(b.slug) + 1 || 99)) || a.title.localeCompare(b.title));
  // A unique illustration for every route stop (see tools/stopart.mjs).
  await mkdir(join(ROOT, 'assets/img/stops'), { recursive: true });
  for (const r of routes) for (const s of r._stops) await writeFile(join(ROOT, 'assets/img/stops', `${s.id}.svg`), stopArtSvg(s, look.art));
  const routesOf = new Map();
  for (const r of routes) for (const s of r._stops) if (s.businessSlug) routesOf.set(s.businessSlug, [...(routesOf.get(s.businessSlug) || []), r]);

  if (CHECK_ONLY) return report(0, `${businesses.length} business files and ${routes.length} routes are valid.`);

  // --- catalogue for the planner: business entries rebuilt from the data files, everything else kept
  const nextCatalog = {};
  for (const b of sorted) {
    nextCatalog[b.slug] = {
      name: b.name, type: b.category, address: b.address ? `${b.address}` : `${site.town}`, phone: b.phone ? prettyPhone(b.phone) : '',
      ...(b.geo ? { lat: b.geo.lat, lng: b.geo.lng } : { mapQuery: `${b.name}, ${b.address || site.town}` }),
      url: `${b.slug}/`, featured: b._featured, ...(b._featured && b.featured.until ? { featuredUntil: b.featured.until } : {}),
      img: b._cardImg.src, blurb: b.tagline || '', ...(weekHours(b.hours) ? { open: weekHours(b.hours) } : {}),
      ...(b.booking ? { booking: { methods: b.booking.methods || ['whatsapp'], type: b.booking.type || 'appointment' }, ...(b.whatsapp ? { whatsapp: digits(b.whatsapp) } : {}) } : {}),
    };
  }
  const businessIds = new Set(businesses.map((b) => b.slug));
  // Events (data/events.json) and things-to-do places (data/places.json).
  for (const [id, c] of Object.entries(eventCatalog)) if (!nextCatalog[id]) nextCatalog[id] = c;
  // Route stops without a business page ("place-<name>"): towns, viewpoints, wine estates not listed yet.
  Object.assign(nextCatalog, placeEntries(routes, site));
  const nextSite = { id: site.id, town: site.town, siteName: site.siteName, sponsor: site.sponsor.name, whatsapp: site.whatsapp, formEndpoint: site.formEndpoint || '', centre: site.centre || null, domain: site.domain, endpoints: site.endpoints };
  // Nearby town sites (site.json "nearby"): their stops, so a plan shared from there opens here with working links.
  const nearby = { towns: [], stops: {} };
  for (const t of site.nearby || []) {
    // base: the neighbour's own domain. folder: its folder beside this one, used on the getonlinesa.co.za/demo/ previews.
    const base = `${t.domain.replace(/\/?$/, '/')}`;
    const folder = t.folder ? `${t.folder.replace(/\/?$/, '/')}` : '';
    nearby.towns.push({ id: t.id, town: t.town, siteName: t.siteName, base, ...(folder ? { folder } : {}) });
    const file = t.folder && join(ROOT, t.folder, 'assets/data.js');
    if (!file || !existsSync(file)) { warn('data/site.json', `nearby town ${t.town}: no catalogue found at ${t.folder}/assets/data.js; its stops won't open here until it is built.`); continue; }
    const theirs = JSON.parse(/window\.CATALOG=(\{.*?\});\n/s.exec(await readFile(file, 'utf8'))[1]);
    for (const [id, c] of Object.entries(theirs)) {
      if (nextCatalog[id] || nearby.stops[id]) continue;
      const keep = ['name', 'type', 'address', 'phone', 'lat', 'lng', 'mapQuery', 'url', 'date', 'endDate', 'time', 'when', 'booking', 'whatsapp'];
      nearby.stops[id] = { ...Object.fromEntries(keep.filter((k) => c[k] != null).map((k) => [k, c[k]])), base, ...(folder ? { folder } : {}), town: t.town };
    }
  }
  const newDataJs = `window.SITE=${JSON.stringify(nextSite)};\nwindow.CATALOG=${JSON.stringify(nextCatalog)};\nwindow.ROUTES=${JSON.stringify(routesForBrowser(routes))};\nwindow.NEARBY=${JSON.stringify(nearby)};\n`;
  await writeFile(join(ROOT, 'assets/data.js'), newDataJs);

  // --- logo / favicon from the town config
  const L = site.logo;
  await writeFile(join(ROOT, 'assets/img/favicon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${L.background}"/><path d="M6 50l18-24 10 12 9-15 15 27z" fill="${L.mountain}"/><text x="32" y="22" font-family="Georgia,serif" font-size="19" font-weight="700" fill="${L.letterColour}" text-anchor="middle">${esc(L.letter)}</text></svg>`);

  // --- web app manifest ("Add to home screen"); icons come from tools/icons.mjs
  const ICONS = [['icon-192.png', 192, 'any'], ['icon-512.png', 512, 'any'], ['icon-maskable-512.png', 512, 'maskable']];
  for (const [f] of [...ICONS, ['icon-180.png']]) if (!existsSync(join(ROOT, 'assets/img', f))) warn(`assets/img/${f}`, 'missing: run "npm run icons" in tools/ so the site can be added to a home screen.');
  const manifest = {
    id: './', name: site.siteName, short_name: site.siteName.length > 12 ? site.town : site.siteName,
    description: site.text?.homeDescription || `Places, events and routes in ${site.town}.`,
    lang: 'en-ZA', start_url: './', scope: './', display: 'standalone', orientation: 'portrait',
    background_color: site.palette?.background || '#ffffff', theme_color: site.themeColour,
    icons: [...ICONS.map(([f, n, purpose]) => ({ src: `assets/img/${f}`, sizes: `${n}x${n}`, type: 'image/png', purpose })), { src: 'assets/img/favicon.svg', sizes: 'any', type: 'image/svg+xml' }],
    shortcuts: [['Events', 'events/'], ['Map', 'map/'], ['My Day', 'my-day/']].map(([name, url]) => ({ name, url })),
  };
  await writeFile(join(ROOT, 'manifest.webmanifest'), `${JSON.stringify(manifest, null, 1)}\n`);

  // --- town look from the config: palette in styles.css, home hero artwork
  if (site.palette) {
    const css = await read('assets/styles.css');
    const vars = Object.entries(site.palette).map(([k, val]) => `--${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}:${val}`).join(';');
    const next = css.replace(/^:root\{[^}]*\}/, `:root{${vars}}`);
    if (next !== css) await writeFile(join(ROOT, 'assets/styles.css'), next);
  }

  // --- versions for cache busting
  const v = async (p) => hash(await read(p));
  const versions = { data: hash(newDataJs), map: await v('assets/map.js'), app: await v('assets/app.js'), track: await v('assets/track.js'), site: await v('assets/styles.css'), base: await v('assets/biz/base.css'), bizjs: await v('assets/biz/business.js'), routescss: await v('assets/routes.css'), routesjs: await v('assets/routes.js'), planner: await v('assets/planner.js') };
  for (const s of Object.keys(STYLES)) versions[s] = await v(`assets/biz/style-${s}.css`);

  // --- town pages from templates/ (home, directory, events, things to do, My Day, advertise, sponsor)
  const townPages = await renderPages(ROOT, { site, esc, frameHead, frameFoot, events: expandedEvents, places: placeData, today, versions, warn, termsBox, USE_LINE });
  for (const [file, html] of townPages) {
    await mkdir(join(ROOT, file, '..'), { recursive: true });
    await writeFile(join(ROOT, file), html);
  }

  // --- event pages (events/<id>/ with event.ics); pages of events that have passed are removed
  const upcomingEvents = expandedEvents.filter((e) => (e.endDate || e.date) >= today).sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || '') || a.name.localeCompare(b.name));
  const seriesMap = new Map();
  for (const e of upcomingEvents) seriesMap.set(e.series, [...(seriesMap.get(e.series) || []), e]);
  const now = `${today.replace(/-/g, '')}T000000Z`; // calendar file stamp: the build day, so files only change when a day's build does
  for (const [id, series] of seriesMap) {
    await mkdir(join(ROOT, 'events', id), { recursive: true });
    await writeFile(join(ROOT, 'events', id, 'index.html'), eventPage(series, { site, esc, frameHead, frameFoot, versions, allUpcoming: upcomingEvents }));
    await writeFile(join(ROOT, 'events', id, 'event.ics'), icsFile(series[0], { site, url: `${site.domain}/events/${id}/`, now }));
  }
  for (const e of await readdir(join(ROOT, 'events'), { withFileTypes: true })) {
    if (!e.isDirectory() || seriesMap.has(e.name)) continue;
    const idx = join(ROOT, 'events', e.name, 'index.html');
    if (existsSync(idx) && (await readFile(idx, 'utf8')).includes(`content="${GENERATOR}"`)) await rm(join(ROOT, 'events', e.name), { recursive: true });
  }

  // --- business pages
  for (const b of businesses) {
    await mkdir(join(ROOT, b.slug), { recursive: true });
    await writeFile(join(ROOT, b.slug, 'index.html'), businessPage(b, { site, root: '../', versions, all: sorted, events, routesOf }));
  }
  const rctx = { site, esc, icon, frameHead, frameFoot, versions, routes, plainName };
  await mkdir(join(ROOT, 'routes'), { recursive: true });
  await writeFile(join(ROOT, 'routes/index.html'), routesIndex(routes, { ...rctx, root: '../' }));
  for (const r of routes) {
    await mkdir(join(ROOT, 'routes', r.slug), { recursive: true });
    await writeFile(join(ROOT, 'routes', r.slug, 'index.html'), routePage(r, { ...rctx, root: '../../' }));
  }
  for (const e of await readdir(join(ROOT, 'routes'), { withFileTypes: true })) {
    if (e.isDirectory() && !routes.some((r) => r.slug === e.name)) warn(`routes/${e.name}`, 'this route page was built from a data file that no longer exists. Delete the folder.');
  }
  // Stop pages for route stops without a business page; stale ones (a stop that left every route) are removed.
  const stopPages = placeStops(routes);
  await mkdir(join(ROOT, 'places'), { recursive: true });
  for (const p of stopPages) {
    await mkdir(join(ROOT, placePath(p)), { recursive: true });
    await writeFile(join(ROOT, placePath(p), 'index.html'), placePage(p, { ...rctx, root: '../../' }));
  }
  for (const e of await readdir(join(ROOT, 'places'), { withFileTypes: true })) {
    if (e.isDirectory() && !stopPages.some((p) => placePath(p) === `places/${e.name}/`)) await rm(join(ROOT, 'places', e.name), { recursive: true });
  }

  // --- listing grids in the existing pages (between <!--biz:NAME--> markers)
  const featuredList = sorted.filter((b) => b._featured);
  const grids = [
    ['index.html', 'featured', featuredList.slice(0, 4), ''],
    ['directory/index.html', 'all', sorted, '../'],
    ['my-day/index.html', 'suggested', featuredList.slice(0, 4), '../'],
  ];
  {
    const file = 'pet-friendly/index.html';
    const pets = sorted.filter(petFriendly);
    const html = await read(file);
    const re = /(<!--biz:pets-->)[\s\S]*?(<!--\/biz:pets-->)/;
    if (!re.test(html)) warn(file, 'marker <!--biz:pets--> not found; listing not updated.');
    else await writeFile(join(ROOT, file), html.replace(re, `$1${pets.length ? pets.map((x) => petCard(x, '../')).join('') : `<p class="empty">No pet-friendly stays are listed in ${esc(site.town)} yet. Run one? <a href="../list-your-business/">List it free</a> and tell us your pet rules.</p>`}$2`));
  }
  for (const [file, name, list, root] of grids) {
    const html = await read(file);
    const re = new RegExp(`(<!--biz:${name}-->)[\\s\\S]*?(<!--/biz:${name}-->)`);
    if (!re.test(html)) { warn(file, `marker <!--biz:${name}--> not found; listing not updated.`); continue; }
    await writeFile(join(ROOT, file), html.replace(re, `$1${list.map((b, i) => card(b, root, { eager: name === 'all' && i === 0 })).join('')}$2`));
  }
  const strips = [
    ['index.html', 'strip', `<div class="rt-strip">${routes.slice(0, site.routes?.stripCount ?? 5).map((r) => routeCard(r, '', { esc, viewOnly: true })).join('')}</div>`],
    ['my-day/index.html', 'start', `<div class="rt-strip rt-strip--compact">${routes.map((r) => routeCard(r, '../', { esc, compact: true })).join('')}</div>`],
  ];
  for (const [file, name, html] of strips) {
    const page = await read(file);
    const re = new RegExp(`(<!--routes:${name}-->)[\\s\\S]*?(<!--/routes:${name}-->)`);
    if (!re.test(page)) { warn(file, `marker <!--routes:${name}--> not found; routes not shown.`); continue; }
    await writeFile(join(ROOT, file), page.replace(re, () => `<!--routes:${name}-->${html}<!--/routes:${name}-->`));
  }

  // --- cache busting in the hand-made pages (they link the same shared files)
  const SHARED = { 'data.js': versions.data, 'app.js': versions.app, 'track.js': versions.track, 'styles.css': versions.site, 'routes.css': versions.routescss, 'routes.js': versions.routesjs, 'planner.js': versions.planner };
  for (const file of HAND_MADE) {
    if (!existsSync(join(ROOT, file))) continue;
    const html = await read(file);
    const next = html.replace(/(assets\/(data\.js|app\.js|track\.js|styles\.css|routes\.css|routes\.js|planner\.js))\?v=[0-9a-z]+/g, (m, path, name) => `${path}?v=${SHARED[name]}`);
    if (next !== html) await writeFile(join(ROOT, file), next);
  }

  // --- robots.txt: previews stay out of search engines; a live site points them at its sitemap
  await writeFile(join(ROOT, 'robots.txt'), site.previewNoindex ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nAllow: /\n\nSitemap: ${site.domain}/sitemap.xml\n`);

  // --- sitemap
  const pages = ['', 'directory/', 'events/', 'map/', 'things-to-do/', 'routes/', 'my-day/', 'advertise/', 'pet-friendly/', 'list-your-business/', 'sponsor/', 'contact/', 'terms/', 'privacy/'];
  const urls = [...pages, ...[...seriesMap.keys()].map((id) => `events/${id}/`), ...routes.map((r) => r._url), ...placeStops(routes).map((p) => placePath(p)), ...sorted.map((b) => `${b.slug}/`)].map((p) => `<url><loc>${site.domain}/${p}</loc></url>`);
  await writeFile(join(ROOT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);

  // --- generated pages whose data file has gone
  for (const e of await readdir(ROOT, { withFileTypes: true })) {
    if (!e.isDirectory() || businessIds.has(e.name) || e.name === 'routes' || townPages.some(([f]) => f.startsWith(`${e.name}/`))) continue;
    const idx = join(ROOT, e.name, 'index.html');
    if (existsSync(idx) && (await readFile(idx, 'utf8')).includes(`content="${GENERATOR}"`)) warn(e.name, 'this page was built from a data file that no longer exists. Delete the folder if the business has gone.');
  }

  report(0, `Built ${businesses.length} business pages (${featuredList.length} featured today, ${today}) and ${routes.length} routes. Styles used: ${[...new Set(businesses.map((b) => b._theme.style))].join(', ')}.`);
}

function report(code, done) {
  for (const w of warnings) console.warn(`warning  ${w}`);
  for (const e of errors) console.error(`ERROR    ${e}`);
  if (errors.length) console.error(`\n${errors.length} error(s). Nothing was written.`);
  else if (done) console.log(done);
  process.exitCode = errors.length ? 1 : code;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
export { main, parseDays, parseTimes, contrast };
