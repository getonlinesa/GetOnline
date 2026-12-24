// Cloudflare Pages Function: POST /api/listing-upload
// Takes the logo and photos from the "List your business free" form and keeps them for 120 days in the
// Workers KV namespace bound as UPLOADS. Answers with a private link for each file, which the form adds to
// the WhatsApp message. Without the UPLOADS binding it answers 503 and the form falls back to WhatsApp.
//
// Limits: 1 logo and 6 photos, JPEG, PNG or WebP only (checked by the file's own bytes), 5 MB a file,
// 25 MB a request, 20 requests an hour from one address. The browser shrinks photos before they are sent.
const TYPES = [
  { ext: 'jpg', type: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'png', type: 'image/png', test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { ext: 'webp', type: 'image/webp', test: (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 },
];
const MAX_FILE = 5 * 1024 * 1024;
const MAX_TOTAL = 25 * 1024 * 1024;
const MAX_PHOTOS = 6;
const KEEP = 120 * 86400;
const PER_HOUR = 20;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const id = () => [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');

export async function onRequestPost({ request, env }) {
  if (!env.UPLOADS) return json({ error: 'Uploads are not set up on this site yet.' }, 503);
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== url.host) return json({ error: 'Not allowed.' }, 403);
  if (Number(request.headers.get('content-length') || 0) > MAX_TOTAL + 64 * 1024) return json({ error: 'Too large. Send at most 25 MB at a time.' }, 413);

  // A simple per-address limit, so the form can't be used to store files in bulk.
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const hourKey = `rate/${ip}/${new Date().toISOString().slice(0, 13)}`;
  const used = Number((await env.UPLOADS.get(hourKey)) || 0);
  if (used >= PER_HOUR) return json({ error: 'Too many uploads from here. Please try again in an hour, or send the photos on WhatsApp.' }, 429);
  await env.UPLOADS.put(hourKey, String(used + 1), { expirationTtl: 3700 });

  let form;
  try { form = await request.formData(); } catch { return json({ error: 'The upload could not be read.' }, 400); }
  if (form.get('website_url')) return json({ files: [] }); // honeypot field, left empty by people
  const business = String(form.get('business') || '').slice(0, 100);
  const town = String(form.get('town') || '').slice(0, 40);
  const files = [...form.getAll('logo').slice(0, 1).map((f) => ['logo', f]), ...form.getAll('photos').slice(0, MAX_PHOTOS).map((f) => ['photo', f])].filter(([, f]) => f && typeof f === 'object' && f.size);
  if (!files.length) return json({ error: 'No pictures were attached.' }, 400);

  let total = 0;
  const out = [];
  const stamp = new Date().toISOString().slice(0, 10);
  for (const [role, f] of files) {
    if (f.size > MAX_FILE) return json({ error: `${f.name || 'A file'} is larger than 5 MB.` }, 413);
    total += f.size;
    if (total > MAX_TOTAL) return json({ error: 'Too large. Send at most 25 MB at a time.' }, 413);
    const bytes = new Uint8Array(await f.arrayBuffer());
    const kind = TYPES.find((t) => t.test(bytes));
    if (!kind) return json({ error: `${f.name || 'A file'} is not a JPEG, PNG or WebP picture.` }, 415);
    const key = `${stamp}-${role}-${id()}.${kind.ext}`;
    await env.UPLOADS.put(`file/${key}`, bytes, { expirationTtl: KEEP, metadata: { type: kind.type, role, business, town, name: String(f.name || '').slice(0, 120) } });
    out.push({ role, url: `${url.origin}/api/listing-file/${key}` });
  }
  return json({ files: out });
}

export const onRequest = () => json({ error: 'Use POST.' }, 405);
