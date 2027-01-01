/**
 * Fonts in two steps: a page first loads only the letters that most texts
 * need, and the whole font only for a text that has others.
 */
import { createHash } from 'node:crypto';
import {
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { join, parse } from 'node:path';
import {
  transform,
  type FontFaceProperty,
  type FontFaceRule,
  type UnicodeRange,
} from 'lightningcss';
import { cache } from './folders.ts';
import { readCharacters } from './font/characters.ts';
import { part } from './font/part.ts';
import { readFont } from './font/woff2.ts';
import { hashed } from './names.ts';

/** The letters of Western Europe and the signs that go with them, as Google serves them, with some more signs. */
export const WESTERN =
  'U+0-FF, U+131, U+152-153, U+2BB-2BC, U+2C6, U+2DA, U+2DC, U+304, U+308, U+329, ' +
  'U+2000-206F, U+20AC, U+2122, U+2190-2194, U+21E7, U+2212, U+2215, U+221E, U+2248, ' +
  'U+2260, U+2264-2265, U+2318, U+2325, U+2713, U+FEFF, U+FFFD';
/** Also the letters of Central Europe, Turkey and Vietnam, and the lines in trees of files. */
export const LATIN = `${WESTERN}, U+100-17F, U+1A0-1B0, U+218-21B, U+1EA0-1EF9, U+2500, U+2502, U+2514, U+251C`;

export class Fonts {
  private readonly files: Map<string, string>;
  private readonly letters: string | undefined;
  private readonly serve: (address: string, content: Buffer) => void;
  private readonly parts = new Map<string, string>();

  /** `files` has the whole fonts. Without `letters`, pages load those. */
  constructor(
    files: Map<string, string>,
    letters: string | undefined,
    serve: (address: string, content: Buffer) => void
  ) {
    this.files = files;
    this.letters = letters;
    this.serve = serve;
  }

  /** The address of what a page loads first of the font `/fonts/KatagamiText-s.woff2`. */
  first(address: string): string {
    const path = this.files.get(address);
    const known = this.parts.get(address);
    if (known || !path || !this.letters) return known ?? address;
    const content = makePart(readFileSync(path), this.letters);
    const [name] = parse(address).name.split('-');
    const made = hashed(`${name}-latin.woff2`, content, '/fonts');
    this.serve(made, content);
    this.parts.set(address, made);
    return made;
  }

  /** Lets a stylesheet load its fonts in two steps. */
  split(css: string): string {
    const { code } = transform({
      filename: 'fonts.css',
      code: Buffer.from(css),
      minify: true,
      visitor: {
        Rule: {
          'font-face': ({ value }) =>
            this.faces(value).map((one) => ({ type: 'font-face', value: one })),
        },
      },
    });
    return code.toString();
  }

  /** Where two faces have a character, the last one counts, so the whole font comes first. */
  private faces(face: FontFaceRule): FontFaceRule[] {
    const source = face.properties.find((one) => one.type === 'source');
    const [font] = source?.value ?? [];
    const address = font?.type === 'url' ? font.value.url.url : '';
    const path = this.files.get(address);
    const isSplit = face.properties.some(
      ({ type }) => type === 'unicode-range'
    );
    if (font?.type !== 'url' || !path || !this.letters || isSplit)
      return [face];
    const url = { ...font.value.url, url: this.first(address) };
    const first = { ...font, value: { ...font.value, url } };
    const rest = face.properties.filter((one) => one !== source);
    const only = (value: UnicodeRange[]): FontFaceProperty => ({
      type: 'unicode-range',
      value,
    });
    return [
      { ...face, properties: [...face.properties, only(spans(path))] },
      {
        ...face,
        properties: [
          ...rest,
          // A browser that can't read the part takes the whole font here too.
          { type: 'source', value: [first, font] },
          only(ranges(this.letters)),
        ],
      },
    ];
  }
}

const ranges = (letters: string): UnicodeRange[] =>
  letters.split(', ').map((one) => {
    const [start, end] = one.slice(2).split('-');
    return { start: parseInt(start!, 16), end: parseInt(end ?? start!, 16) };
  });

/** So many characters that a font lacks can be in a range, to have fewer ranges. */
const GAP = 16;

/** All characters of a font. Ranges don't go over pictures, which many texts have: they would load the font for nothing. */
function spans(path: string): UnicodeRange[] {
  const { tables } = readFont(readFileSync(path));
  const characters = readCharacters(
    tables.find(({ name }) => name === 'cmap')!.data
  );
  const all: UnicodeRange[] = [];
  for (const one of Array.from(characters.keys()).sort((a, b) => a - b)) {
    const last = all.at(-1);
    if (last && one - last.end <= GAP && !hasPicture(last.end + 1, one))
      last.end = one;
    else all.push({ start: one, end: one });
  }
  return all;
}
const hasPicture = (start: number, end: number) =>
  Array.from({ length: end - start }, (_, i) =>
    String.fromCodePoint(start + i)
  ).some((one) => /\p{Extended_Pictographic}/u.test(one));

/** Makes a part, or takes the one that was made from the same before: packing it takes a second. */
function makePart(font: Buffer, letters: string): Buffer {
  const all = createHash('sha256').update(letters).update(font);
  const code = join(import.meta.dirname, 'font');
  for (const name of globSync('*.ts', { cwd: code }).sort())
    all.update(readFileSync(join(code, name)));
  const folder = join(cache, 'fonts');
  const path = join(folder, all.digest('hex').slice(0, 32));
  if (existsSync(path)) return readFileSync(path);
  const wanted = ranges(letters);
  const made = part(font, (character) =>
    wanted.some(({ start, end }) => character >= start && character <= end)
  );
  mkdirSync(folder, { recursive: true });
  // Another build can make the same one at this moment.
  writeFileSync(`${path}.${process.pid}`, made);
  renameSync(`${path}.${process.pid}`, path);
  return made;
}
