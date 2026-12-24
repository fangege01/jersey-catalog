// Offline only. Supply a JSON array of published cover keys and a local
// directory containing the public originals as <media-id>.webp.
// node scripts/prepare-card-images.mjs keys.json ./originals
// Reuse the project's existing Sharp installation; never write to R2 or D1.
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';

const [, , input, originals] = process.argv;
if (!input || !originals) throw new Error('Expected keys.json and a directory of originals');
const keys = JSON.parse((await readFile(input, 'utf8')).replace(/^\uFEFF/, ''));
if (!Array.isArray(keys) || !keys.length) throw new Error('Missing published keys');
const directory = 'public/teal/responsive/cards';
await mkdir(directory, { recursive: true });
const manifest = {};
let total = 0;
for (const key of [...new Set(keys)].sort()) {
  const id = /^media\/([a-f0-9]{20})\/[\w.-]+\.webp$/i.exec(key)?.[1];
  if (!id) throw new Error('Unexpected media key');
  const bytes = await readFile(join(originals, id + '.webp'));
  const { width, height, pages, format, orientation } = await sharp(bytes).metadata();
  if (format !== 'webp' || pages > 1 || orientation > 1) continue;
  const variants = [];
  for (const target of [384, 640]) {
    if (Math.min(width, height) <= target) continue;
    // The layout uses square object-cover. Keep all source pixels in frame
    // and size the shorter edge, without cropping the original composition.
    const { data, info } = await sharp(bytes)
      .resize(target, target, { fit: 'outside', withoutEnlargement: true })
      .webp({ quality: 84, effort: 4 })
      .toBuffer({ resolveWithObject: true });
    if (data.length >= bytes.length * 0.9) continue;
    const hash = createHash('sha256').update(data).digest('hex').slice(0, 20);
    await writeFile(join(directory, hash + '.webp'), data);
    variants.push([info.width, hash]);
    total += data.length;
  }
  if (variants.length) manifest[key] = [width, variants];
}
await writeFile('src/features/storefront/cardImages.json', '{\n' +
  Object.entries(manifest).map(([k, v]) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(v)).join(',\n') +
  '\n}\n');
console.log({ covers: keys.length, responsive: Object.keys(manifest).length, total });
