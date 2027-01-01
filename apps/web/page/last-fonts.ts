/**
 * Gets the fonts that GT Page needed the last time, so that they are there
 * before its texts are. Otherwise a text moves when its font comes.
 */
import { isPart, onFont, rulesOf, take } from './fonts.ts';

const KEY = 'gt-page-fonts';
/** How long GT Page waits for them, in milliseconds. From a browser's own files they take a few. */
const PATIENCE = 200;

function read(): string[] {
  try {
    const files = JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[];
    // A later version can have other files.
    return files.filter((file) => rulesOf(file).length);
  } catch {
    return [];
  }
}
function write(files: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(files));
  } catch {
    // Then the next visit begins without them.
  }
}

/**
 * A sign that nobody can see. Only first parts are for it, because the rule for
 * a whole font names just what that has. For a letter, both of them would load.
 */
const SIGN = '\u0001';

/** Loads the first part of a font. */
async function loadPart(file: string) {
  const { style } = rulesOf(file)[0]!;
  const family = style.getPropertyValue('font-family');
  const slant = style.getPropertyValue('font-style') || 'normal';
  await document.fonts.load(`${slant} 1em ${family}`, SIGN);
}

/** `KatagamiText` for each of its files. */
const nameOf = (file: string) => file.split('-')[0]!;
/** What is needed of each font: its first part or the whole. */
const needed = new Map(read().map((file) => [nameOf(file), file]));

const loads = Array.from(needed.values(), (file) =>
  isPart(file) ? loadPart(file) : take(file)
);
/** Once the fonts of the last time are here, or when that takes too long. */
export const lastFonts = Promise.race([
  Promise.allSettled(loads),
  new Promise((done) => setTimeout(done, PATIENCE)),
]);

onFont((file) => {
  const known = needed.get(nameOf(file));
  if (known && (known === file || isPart(file))) return;
  needed.set(nameOf(file), file);
  write(Array.from(needed.values()));
});

/** Whether someone reads a language in Greek or Cyrillic letters, which only the whole font has. */
const isOther = navigator.languages.some((one) =>
  /^(?:be|bg|el|kk|ky|mk|mn|ru|sr|tg|tt|uk)\b/.test(one)
);
if (isOther && !needed.size)
  void document.fonts.load("1em 'Katagami Text'", 'Я');
