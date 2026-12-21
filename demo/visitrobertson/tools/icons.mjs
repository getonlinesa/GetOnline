// App icons for "Add to home screen", from the town logo that build.mjs writes to assets/img/favicon.svg.
// Run after the logo colours change: `npm install` once, then `npm run icons` (in tools/), then build again.
//   icon-192.png, icon-512.png   the logo as it is (Android, desktop)
//   icon-maskable-512.png        the logo on a full square of its own colour, so Android can crop it to any shape
//   icon-180.png                 iPhone and iPad home screen
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const svg = await readFile(join(ROOT, 'assets/img/favicon.svg'), 'utf8');
const bg = /<rect[^>]*fill="([^"]+)"/.exec(svg)?.[1] || '#ffffff';
const square = svg.replace(/(<rect[^>]*?) rx="\d+"/, '$1');
const out = (f) => join(ROOT, 'assets/img', f);
const render = (src, size) => sharp(Buffer.from(src), { density: Math.ceil((72 * size) / 64) }).resize(size, size).png();

await render(svg, 192).toFile(out('icon-192.png'));
await render(svg, 512).toFile(out('icon-512.png'));
await render(square, 180).toFile(out('icon-180.png'));
const inner = await render(square, 410).toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: bg } }).composite([{ input: inner, gravity: 'centre' }]).png().toFile(out('icon-maskable-512.png'));
console.log('Wrote icon-192.png, icon-512.png, icon-maskable-512.png and icon-180.png');
