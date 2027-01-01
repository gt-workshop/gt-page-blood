/** The fonts of the app, which are those of the website as plain TrueType files. */
import { globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import decompress from 'woff2-encoder/decompress';
import { publicFiles } from './folders.ts';

/**
 * Writes our fonts into a folder. The website packs them for the way through the network. A Mac needs 4 ms or more to
 * open a packed one, and that again for every weight, but only 0.2 ms for a plain one. Other systems can't open packed ones
 * everywhere.
 */
export async function writeFonts(folder: string) {
  const cwd = join(publicFiles, 'fonts');
  mkdirSync(folder, { recursive: true });
  for (const name of globSync('Katagami*.woff2', { cwd })) {
    const font = await decompress(readFileSync(join(cwd, name)));
    writeFileSync(join(folder, plain(name)), font);
  }
}

/** A stylesheet that takes the fonts from these files. */
export const withPlainFonts = (styles: string) =>
  plain(styles.replaceAll(" format('woff2')", ''));

const plain = (names: string) => names.replaceAll('.woff2', '.ttf');
