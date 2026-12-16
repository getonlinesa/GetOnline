// Converts the original photos in data/photos/<slug>/ to WebP in assets/businesses/<slug>/,
// and route hero images in data/route-photos/<slug>/ to WebP in assets/routes/<slug>/.
// Each photo gets a 1600px-wide version (<name>.webp) and an 800px one (<name>-800.webp) for phones.
// Usage (from the tools folder): npm install, then npm run images [-- <slug>]
import { readdir, mkdir, stat } from 'node:fs/promises';
import { join, parse } from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const only = process.argv[2];
const SIZES = [[1600, ''], [800, '-800']];
const SETS = [[join(ROOT, 'data/photos'), join(ROOT, 'assets/businesses')], [join(ROOT, 'data/route-photos'), join(ROOT, 'assets/routes')]];

for (const [SRC, OUT] of SETS) {
  if (!existsSync(SRC)) continue;
  for (const slug of await readdir(SRC)) {
    if (only && slug !== only) continue;
    const dir = join(SRC, slug);
    if (!(await stat(dir)).isDirectory()) continue;
    await mkdir(join(OUT, slug), { recursive: true });
    for (const file of await readdir(dir)) {
      if (!/\.(jpe?g|png|webp|svg|heic|tiff?)$/i.test(file)) continue;
      const { name } = parse(file);
      for (const [width, suffix] of SIZES) {
        const target = join(OUT, slug, `${name}${suffix}.webp`);
        await sharp(join(dir, file), { density: 200 })
          .rotate()
          .resize({ width, height: Math.round(width * 0.625), fit: 'cover', position: 'attention' })
          .webp({ quality: 74, effort: 5 })
          .toFile(target);
        console.log(`${OUT.endsWith('routes') ? 'routes/' : ''}${slug}/${name}${suffix}.webp`);
      }
    }
  }
}
