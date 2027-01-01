/**
 * Fonts in two steps: a page first loads only the letters that most texts
 * need, and the whole font only for a text that has others.
 */
import { readFileSync } from 'node:fs';
import { parse } from 'node:path';
import {
  transform,
  type FontFaceRule,
  type FontWeight,
  type Source,
  type UnicodeRange,
} from 'lightningcss';
import { hashed } from './names.ts';
import type { Site } from './site.ts';
import { charactersOf, cut } from './subset.ts';

/** The letters of Western Europe and the signs that go with them, as Google serves them, with some more signs. */
export const WESTERN =
  'U+0-FF, U+131, U+152-153, U+2BB-2BC, U+2C6, U+2DA, U+2DC, U+304, U+308, U+329, ' +
  'U+2000-206F, U+20AC, U+2122, U+2190-2194, U+21E7, U+2212, U+2215, U+221E, U+2248, ' +
  'U+2260, U+2264-2265, U+2318, U+2325, U+2713, U+FEFF, U+FFFD';
/** Also the letters of Central Europe, Turkey and Vietnam, and the lines in trees of files. */
export const LATIN = `${WESTERN}, U+100-17F, U+1A0-1B0, U+218-21B, U+1EA0-1EF9, U+2500, U+2502, U+2514, U+251C`;

/** What is made of a font. */
type Split = {
  /** The address of its first part. */
  first: string;
  /** All characters that the whole font has. */
  all: UnicodeRange[];
};

export class Fonts {
  private readonly files: Map<string, string>;
  private readonly letters: string | undefined;
  private readonly light: boolean;
  private readonly serve: (address: string, content: Buffer) => void;
  private readonly made = new Map<string, Promise<Split>>();

  /** `files` has the whole fonts. Without `letters`, pages load those. */
  constructor(
    files: Map<string, string>,
    { letters, light = false }: Pick<Site, 'letters' | 'light'>,
    serve: (address: string, content: Buffer) => void
  ) {
    this.files = files;
    this.letters = letters;
    this.light = light;
    this.serve = serve;
  }

  /** The address of what a page loads first of the font `/fonts/KatagamiText-s.woff2`. */
  async first(address: string): Promise<string> {
    if (!this.letters) return address;
    return (await this.parts(address, this.letters)).first;
  }

  /** A font with only the characters of a text, as an address that has all of it inside. */
  async only(address: string, text: string): Promise<string> {
    const font = await cut(this.whole(address), text, this.light);
    return `data:font/woff2;base64,${font.toString('base64')}`;
  }

  /** Lets a stylesheet load its fonts in two steps. */
  async split(css: string): Promise<string> {
    const { letters, light } = this;
    if (!letters) return css;
    const named = Array.from(this.files.keys()).filter(
      (one) => one.endsWith('.woff2') && css.includes(one)
    );
    const splits = new Map(
      await Promise.all(
        named.map(async (one) => [one, await this.parts(one, letters)] as const)
      )
    );
    const { code } = transform({
      filename: 'fonts.css',
      code: Buffer.from(css),
      minify: true,
      visitor: {
        Rule: {
          'font-face': ({ value }) =>
            faces(value, splits, letters, light).map((one) => ({
              type: 'font-face',
              value: one,
            })),
        },
      },
    });
    return code.toString();
  }

  private parts(address: string, letters: string): Promise<Split> {
    const made = this.made.get(address) ?? this.make(address, letters);
    this.made.set(address, made);
    return made;
  }

  private whole(address: string): Buffer {
    const path = this.files.get(address);
    if (!path) throw new Error(`There is no font ${address}`);
    return readFileSync(path);
  }

  private async make(address: string, letters: string): Promise<Split> {
    const font = this.whole(address);
    const content = await cut(font, textOf(ranges(letters)), this.light);
    const [name] = parse(address).name.split('-');
    const first = hashed(`${name}-latin.woff2`, content, '/fonts');
    this.serve(first, content);
    return { first, all: spans(await charactersOf(font)) };
  }
}

/**
 * Two faces in the place of one. Where both have a character, the last one
 * counts, so the whole font comes first. A third one has the light weights when
 * the first part is without them.
 */
function faces(
  face: FontFaceRule,
  splits: Map<string, Split>,
  letters: string,
  light: boolean
): FontFaceRule[] {
  const source = face.properties.find((one) => one.type === 'source');
  const [font] = source?.value ?? [];
  const split =
    font?.type === 'url' ? splits.get(font.value.url.url) : undefined;
  const isSplit = face.properties.some(({ type }) => type === 'unicode-range');
  if (font?.type !== 'url' || !split || isSplit) return [face];
  const url = { ...font.value.url, url: split.first };
  const first = { ...font, value: { ...font.value, url } };
  const weights = face.properties.find((one) => one.type === 'font-weight');
  const [lightest, heaviest] = weights?.value ?? [];
  if (!lightest || !heaviest) throw new Error('A font has no weights');
  const rest = face.properties.filter(
    (one) => one !== source && one !== weights
  );
  const made = (
    value: Source[],
    weights: [FontWeight, FontWeight],
    characters: UnicodeRange[]
  ): FontFaceRule => ({
    ...face,
    properties: [
      ...rest,
      { type: 'font-weight', value: weights },
      { type: 'source', value },
      { type: 'unicode-range', value: characters },
    ],
  });
  const from = light ? lightest : weighing(400);
  return [
    made([font], [from, heaviest], split.all),
    // A browser that can't read the part takes the whole font here too.
    made([first, font], [from, heaviest], ranges(letters)),
    ...(light ? [] : [made([font], [lightest, weighing(399)], split.all)]),
  ];
}

const weighing = (value: number): FontWeight => ({
  type: 'absolute',
  value: { type: 'weight', value },
});

const ranges = (letters: string): UnicodeRange[] =>
  letters.split(', ').map((one) => {
    const [start, end] = one.slice(2).split('-');
    return { start: parseInt(start!, 16), end: parseInt(end ?? start!, 16) };
  });

/** All characters of these ranges. */
const textOf = (ranges: UnicodeRange[]) =>
  ranges
    .flatMap(({ start, end }) =>
      Array.from({ length: end - start + 1 }, (_, i) => start + i)
    )
    .map((one) => String.fromCodePoint(one))
    .join('');

/** The ranges of a font. They have no character that it lacks, because a browser loads a font for anything in there. */
function spans(characters: number[]): UnicodeRange[] {
  const all: UnicodeRange[] = [];
  for (const one of characters) {
    const last = all.at(-1);
    if (last?.end === one - 1) last.end = one;
    else all.push({ start: one, end: one });
  }
  return all;
}
