// Recolours the illustrated artwork (hero, category cards, placeholder photos, route heroes) to the town's art colours.
//
//   node tools/art.mjs      then   npm run images  (in tools/, to remake the WebP photos)
//
// The artwork uses seven colour roles. data/site.json sets them under "art" (or under the chosen entry of "palettes").
// assets/img/art-colours.json remembers the colours the files have now, so running it twice is safe and a town can
// switch palettes as often as it likes. Shapes are not changed; a town's own hero (site.heroImage) can be any SVG.
import { readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { townLook } from './look.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ROLES = ['sky', 'sun', 'mountain', 'ridge', 'field', 'rows', 'accent'];
// The colours the Visit Robertson artwork was drawn in.
const ORIGINAL = { sky: '#f3d9b1', sun: '#d9a441', mountain: '#6d6a8a', ridge: '#1d3022', field: '#6f8f4e', rows: '#2f4a33', accent: '#7a1f3d' };

const site = JSON.parse(await readFile(join(ROOT, 'data/site.json'), 'utf8'));
const want = townLook(site).art;
if (!want) { console.log('No "art" colours in data/site.json; nothing to do.'); process.exit(0); }
const stateFile = join(ROOT, 'assets/img/art-colours.json');
const have = existsSync(stateFile) ? JSON.parse(await readFile(stateFile, 'utf8')) : ORIGINAL;
for (const r of ROLES) if (!/^#[0-9a-f]{6}$/i.test(want[r] || '')) { console.error(`art.${r} must be a colour like #2f4a33`); process.exit(1); }

async function files(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const e of await readdir(dir)) {
    const p = join(dir, e);
    if ((await stat(p)).isDirectory()) { if (e !== 'stops') out.push(...await files(p)); }
    else if (e.endsWith('.svg') && !['favicon.svg'].includes(e)) out.push(p);
  }
  return out;
}
const all = [...await files(join(ROOT, 'assets/img')), ...await files(join(ROOT, 'data/photos')), ...await files(join(ROOT, 'data/route-photos'))];
let changed = 0;
for (const f of all) {
  let s = await readFile(f, 'utf8');
  const before = s;
  // Two steps through placeholders, so swapping two colours can't chain.
  ROLES.forEach((r, i) => { s = s.replace(new RegExp(have[r], 'gi'), `@@art${i}@@`); });
  ROLES.forEach((r, i) => { s = s.replaceAll(`@@art${i}@@`, want[r]); });
  if (s !== before) { await writeFile(f, s); changed++; }
}
await writeFile(stateFile, `${JSON.stringify(Object.fromEntries(ROLES.map((r) => [r, want[r]])), null, 2)}\n`);
console.log(`Recoloured ${changed} of ${all.length} artwork files. Now run "npm run images" in tools/ to remake the WebP photos.`);
