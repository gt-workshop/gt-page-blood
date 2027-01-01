/** Makes a font smaller by leaving out characters. Those that stay look and behave as before. */
import { readCharacters, writeCharacters } from './characters.ts';
import { readDistances } from './distances.ts';
import { keepVariations, Outlines } from './outlines.ts';
import { readReplacements } from './replacements.ts';
import { clearRows } from './variations.ts';
import { keepWidths, keepWidthVariations } from './widths.ts';
import { readFont, writeFont } from './woff2.ts';

/** Glyphs keep their numbers. Those that no text can show are empty. */
export function part(
  file: Buffer,
  isWanted: (character: number) => boolean
): Buffer {
  const font = readFont(file);
  const table = (name: string) => {
    const own = font.tables.find((one) => one.name === name);
    if (!own) throw new Error(`The font has no table ${name}`);
    return own.data;
  };
  const characters = new Map(
    Array.from(readCharacters(table('cmap'))).filter(([one]) => isWanted(one))
  );
  const replacements = readReplacements(table('GSUB'));
  const outlines = new Outlines(table('glyf'));
  // The first glyph stands for characters that the font lacks.
  const glyphs = new Set([0, ...characters.values()]);
  replacements.grow(glyphs);
  outlines.addParts(glyphs);
  const variations = new Set<number>();
  const distances = readDistances(table('GPOS'), variations).write(glyphs);

  const changes = new Map<string, (own: Buffer) => Buffer>([
    ['cmap', () => writeCharacters(characters)],
    ['glyf', () => outlines.keep(glyphs)],
    ['gvar', (own) => keepVariations(own, glyphs)],
    ['hmtx', (own) => keepWidths(own, table('hhea').readUInt16BE(34), glyphs)],
    ['HVAR', (own) => keepWidthVariations(own, glyphs)],
    ['GSUB', () => replacements.write(glyphs)],
    ['GPOS', () => distances],
    ['GDEF', (own) => keepRows(own, variations)],
  ]);
  const tables = font.tables.map((one) => {
    const data = changes.get(one.name)?.(one.data);
    if (!data) return one;
    // The outlines are in another form here than in the font itself.
    return { ...one, data, size: one.name === 'glyf' ? one.size : data.length };
  });
  return writeFont({ ...font, tables });
}

/** The table `GDEF` with only some rows of its store, which is the last thing that it names. */
function keepRows(table: Buffer, used: Set<number>): Buffer {
  const kept = Buffer.from(table);
  clearRows(kept.subarray(table.readUInt32BE(14)), used);
  return kept;
}
