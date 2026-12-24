// Cloudflare Pages Function: POST /api/listing-submit
// The "List your business free" form posts here. This function:
//  1. keeps the logo and photos for 120 days in the Workers KV namespace bound as UPLOADS, with a private link each;
//  2. sends the details and the picture links to the Get Online SA Google Form "Free listing sign-ups (town sites)",
//     which emails getonlinesa@gmail.com and keeps every sign-up under Responses;
//  3. keeps a copy of the sign-up in KV for a year, in case Google is unreachable;
//  4. emails the sign-up to getonlinesa@gmail.com with the logo and photos attached, through the
//     listing-mailer Worker (workers/listing-mailer), bound to this project as the Service binding MAILER.
// The visitor only sees a thank-you message.
//
// Picture limits: 1 logo and 6 photos, JPEG, PNG or WebP only (checked by the file's own bytes), 5 MB a file,
// 25 MB a request. 10 sign-ups an hour from one address. The browser shrinks photos before they are sent.
const GOOGLE_FORM = 'https://docs.google.com/forms/d/e/1FAIpQLSeemMhLWDU2v84PaDetD8mTIOcGOq07QX5_TAr-h0_vxRGBqA/formResponse';
// Google Form question ids (entry.<id>), by question title.
const ENTRY = {
  town: 600862130, business: 1804893822, category: 394938458, contact: 360247192, email: 66167939, phone: 297967866,
  address: 84203579, links: 175263036, hours: 1051566937, description: 1969306824, pictures: 1212202671, confirmations: 1681358556,
};
const TYPES = [
  { ext: 'jpg', type: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'png', type: 'image/png', test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { ext: 'webp', type: 'image/webp', test: (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 },
];
const MAX_FILE = 5 * 1024 * 1024;
const MAX_TOTAL = 25 * 1024 * 1024;
const MAX_PHOTOS = 6;
const KEEP_FILES = 120 * 86400;
const KEEP_COPY = 365 * 86400;
const PER_HOUR = 10;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const rid = () => [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
const text = (form, name, max = 600) => String(form.get(name) || '').replace(/\r\n/g, '\n').trim().slice(0, max);

export async function onRequestPost({ request, env }) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== url.host) return json({ error: 'Not allowed.' }, 403);
  if (Number(request.headers.get('content-length') || 0) > MAX_TOTAL + 256 * 1024) return json({ error: 'The pictures are too large. Please send at most 25 MB at a time.' }, 413);

  let form;
  try { form = await request.formData(); } catch { return json({ error: 'The form could not be read. Please try again.' }, 400); }
  if (form.get('website_url')) return json({ ok: true }); // honeypot field, left empty by people

  const f = {
    town: text(form, 'Town', 40), business: text(form, 'Business name', 100), slogan: text(form, 'Slogan', 80),
    category: text(form, 'Category', 40), address: text(form, 'Address', 150), phone: text(form, 'Business phone', 40),
    whatsapp: text(form, 'WhatsApp', 40), email: text(form, 'Business email', 120), website: text(form, 'Website', 200),
    facebook: text(form, 'Facebook', 200), instagram: text(form, 'Instagram', 100), hours: text(form, 'Opening hours', 300),
    description: text(form, 'Description', 300), contact: text(form, 'Contact person', 80),
    confirmed: text(form, 'Business confirms details and photos', 10), terms: text(form, 'Terms accepted', 80),
    // Optional page questions
    about: text(form, 'About', 1200), offer: text(form, 'Offer', 1500), highlights: text(form, 'Highlights', 300),
    booking: text(form, 'Booking', 40), bookingLink: text(form, 'Booking link', 300), price: text(form, 'Price range', 20),
    checkIn: text(form, 'Check-in', 20), checkOut: text(form, 'Check-out', 20), amenities: text(form, 'Amenities', 400),
    pets: text(form, 'Pets', 40), petNotes: text(form, 'Pet notes', 150),
  };
  const stay = f.category === 'Stay'
    ? [f.checkIn && `Check-in from ${f.checkIn}`, f.checkOut && `Check-out by ${f.checkOut}`, f.amenities && `Amenities: ${f.amenities}`,
      f.pets && `Pets: ${f.pets}${f.petNotes ? ` (${f.petNotes})` : ''}`].filter(Boolean).join('\n')
    : '';
  const bookingLine = [f.booking, f.booking === 'Online booking link' && f.bookingLink].filter(Boolean).join(': ');
  if (!f.business || !f.contact || !f.email || !f.phone || !f.category || !f.description || !f.address) return json({ error: 'Please fill in every required field.' }, 400);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) return json({ error: 'Please check the email address.' }, 400);
  if (f.confirmed !== 'Yes' || !f.terms.startsWith('Yes')) return json({ error: 'Please tick both boxes at the end of the form.' }, 400);

  // A simple per-address limit, so the form can't be used to store files or send sign-ups in bulk.
  if (env.UPLOADS) {
    const ip = request.headers.get('cf-connecting-ip') || 'unknown';
    const hourKey = `rate/submit/${ip}/${new Date().toISOString().slice(0, 13)}`;
    const used = Number((await env.UPLOADS.get(hourKey)) || 0);
    if (used >= PER_HOUR) return json({ error: 'Too many sign-ups from here. Please try again in an hour.' }, 429);
    await env.UPLOADS.put(hourKey, String(used + 1), { expirationTtl: 3700 });
  }

  // Pictures
  const files = [...form.getAll('logo').slice(0, 1).map((x) => ['logo', x]), ...form.getAll('photos').slice(0, MAX_PHOTOS).map((x) => ['photo', x])].filter(([, x]) => x && typeof x === 'object' && x.size);
  const links = { logo: [], photo: [] };
  const pics = []; // checked pictures, for the email attachments
  let total = 0;
  for (const [role, file] of files) {
    if (file.size > MAX_FILE) return json({ error: `${file.name || 'A picture'} is larger than 5 MB.` }, 413);
    total += file.size;
    if (total > MAX_TOTAL) return json({ error: 'The pictures are too large. Please send at most 25 MB at a time.' }, 413);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = TYPES.find((t) => t.test(bytes));
    if (!kind) return json({ error: `${file.name || 'A picture'} is not a JPEG, PNG or WebP picture.` }, 415);
    pics.push({ role, bytes, kind });
  }
  let pictureNote = files.length ? '' : 'None attached. The business may send them on WhatsApp.';
  if (files.length && !env.UPLOADS) pictureNote = `${files.length} picture(s) chosen. They are attached to the sign-up email, if it was sent.`;
  if (files.length && env.UPLOADS) {
    const stamp = new Date().toISOString().slice(0, 10);
    for (const { role, bytes, kind } of pics) {
      const key = `${stamp}-${role}-${rid()}.${kind.ext}`;
      await env.UPLOADS.put(`file/${key}`, bytes, { expirationTtl: KEEP_FILES, metadata: { type: kind.type, role, business: f.business, town: f.town } });
      links[role].push(`${url.origin}/api/listing-file/${key}`);
    }
  }
  const pictures = pictureNote || [
    links.logo.length ? `Logo: ${links.logo[0]}` : 'Logo: none',
    ...links.photo.map((l, i) => `Photo ${i + 1}: ${l}`),
    '(Links work for 120 days.)',
  ].join('\n');

  const answers = {
    town: `${f.town} (${url.host})`,
    business: f.business,
    category: f.category,
    contact: f.contact,
    email: f.email,
    phone: [`Phone: ${f.phone}`, f.whatsapp ? `WhatsApp: ${f.whatsapp}` : ''].filter(Boolean).join('\n'),
    address: f.address,
    links: [f.website && `Website: ${f.website}`, f.facebook && `Facebook: ${f.facebook}`, f.instagram && `Instagram: ${f.instagram}`].filter(Boolean).join('\n') || 'None given',
    hours: f.hours || 'Not given',
    description: [
      f.description, f.slogan ? `Slogan: ${f.slogan}` : '',
      f.about ? `\nMore about the business:\n${f.about}` : '',
      f.offer ? `\nWhat they offer:\n${f.offer}` : '',
      f.highlights ? `\nWhat makes them stand out:\n${f.highlights}` : '',
      bookingLine ? `\nBooking: ${bookingLine}` : '', f.price ? `Price range: ${f.price}` : '',
      stay ? `\nStay details:\n${stay}` : '',
    ].filter(Boolean).join('\n'),
    pictures,
    confirmations: `Owner or manager, details correct, may share the pictures: ${f.confirmed}\nTerms and privacy accepted: ${f.terms}`,
  };

  // Copy in KV first, so nothing is lost if Google is unreachable.
  let saved = false;
  if (env.UPLOADS) {
    try {
      await env.UPLOADS.put(`listing/${new Date().toISOString()}-${rid().slice(0, 8)}.json`, JSON.stringify({ at: new Date().toISOString(), site: url.host, ...answers }), { expirationTtl: KEEP_COPY });
      saved = true;
    } catch { /* keep going */ }
  }

  let sent = false;
  try {
    const body = new URLSearchParams();
    for (const [k, v] of Object.entries(answers)) body.set(`entry.${ENTRY[k]}`, v);
    const res = await fetch(GOOGLE_FORM, { method: 'POST', body, redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    sent = res.status === 200 || (res.status >= 300 && res.status < 400);
  } catch { /* handled below */ }

  // Email with the pictures attached.
  let mailed = false;
  if (env.MAILER) {
    try {
      const slug = f.business.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'listing';
      let n = 0;
      const mail = {
        town: f.town || url.host,
        business: f.business,
        replyTo: f.email,
        lines: [
          ['Town', answers.town], ['Business', answers.business], ['Category', answers.category], ['Contact person', answers.contact],
          ['Email', answers.email], ['Numbers', answers.phone], ['Address', answers.address], ['Website and social', answers.links],
          ['Opening hours', answers.hours], ['Description', [f.description, f.slogan ? `Slogan: ${f.slogan}` : ''].filter(Boolean).join('\n')],
          ['More about the business', f.about], ['What they offer', f.offer], ['Stand-out points', f.highlights],
          ['Booking', bookingLine], ['Price range', f.price], ['Stay details', stay],
          ['Confirmations', answers.confirmations],
        ].filter(([, v]) => v),
        links: [...links.logo, ...links.photo],
        files: pics.map(({ role, bytes, kind }) => ({
          filename: role === 'logo' ? `${slug}-logo.${kind.ext}` : `${slug}-photo-${++n}.${kind.ext}`,
          type: kind.type,
          content: b64(bytes),
        })),
      };
      const res = await env.MAILER.fetch('https://listing-mailer/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(mail) });
      mailed = res.ok;
    } catch { /* the Google Form and the KV copy still have it */ }
  }

  if (!sent && !saved && !mailed) return json({ error: 'Your listing did not send. Please try again in a minute, or contact us on WhatsApp.' }, 502);
  return json({ ok: true });
}

export const onRequest = () => json({ error: 'Use POST.' }, 405);
