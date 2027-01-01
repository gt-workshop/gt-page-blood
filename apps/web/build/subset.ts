/** Cuts parts out of fonts and says what is in a font. HarfBuzz does both. */
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { convert } from 'fontverter';
import { Blob, Face } from 'harfbuzzjs';
import subset from 'subset-font';
import { app, cache } from './folders.ts';
import { withoutLight } from './weights.ts';

/**
 * What the letters of a part can do together: all that browsers use on their
 * own, and then what our styles ask for. A test says when they ask for more.
 * With every feature that our fonts have, the parts are 60 to 90% bigger.
 */
const FEATURES = `
  ccmp locl rlig rclt rvrn liga clig calt
  kern mark mkmk frac numr dnom
  tnum cv05
`
  .trim()
  .split(/\s+/);

let last: Promise<unknown> = Promise.resolve();
/**
 * Waits for its turn. Two fonts can't be unpacked at once: the second would
 * take the place in memory where the first one still is.
 */
function inTurn<T>(act: () => Promise<T>): Promise<T> {
  const made = last.then(act, act);
  last = made;
  return made;
}

/** All characters that a font has, by number. */
export async function charactersOf(font: Buffer): Promise<number[]> {
  const plain = await inTurn(() => convert(font, 'truetype'));
  const all = Array.from(new Face(new Blob(plain)).collectUnicodes());
  if (!all.length) throw new Error('This font has no characters');
  return all;
}

/**
 * The part of a font that has these characters, in all of its weights or only
 * from the regular one up. It takes a second to pack, so it's kept for the next
 * builds.
 */
export async function cut(
  font: Buffer,
  characters: string,
  light: boolean
): Promise<Buffer> {
  const made = createHash('sha256')
    .update(JSON.stringify([characters, FEATURES, light]))
    // This has the versions of the packages.
    .update(readFileSync(join(app, 'package.json')))
    .update(readFileSync(join(app, 'build/weights.ts')))
    .update(font)
    .digest('hex');
  const folder = join(cache, 'fonts');
  const path = join(folder, made.slice(0, 32));
  if (existsSync(path)) return readFileSync(path);
  const part = await inTurn(async () => {
    const plain = await subset(font, characters, {
      targetFormat: 'truetype',
      keepFeatures: FEATURES,
    });
    return convert(light ? plain : withoutLight(plain), 'woff2');
  });
  mkdirSync(folder, { recursive: true });
  // Another build can make the same one at this moment.
  writeFileSync(`${path}.${process.pid}`, part);
  renameSync(`${path}.${process.pid}`, path);
  return part;
}
