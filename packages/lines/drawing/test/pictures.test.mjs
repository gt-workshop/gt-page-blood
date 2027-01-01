// Random paragraphs as pictures, in Chrome and in ours. A few pixels are different where a letter is right between two of the
// quarters of a pixel that letters can stand on. SEEDS=new tries other paragraphs, and SEED=<the seed that was printed> tries
// those again.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { seedOr } from '../../../../tools/bloodjs/test/seeds.mts';
import { decode } from '../../../../tools/compare/picture.mjs';
import { openChrome } from '../../native/test/chrome.mjs';
import { build, textOf } from '../../native/test/ours.mjs';
import {
  endsOf,
  NONE,
  paragraphOf,
  randomFrom,
} from '../../native/test/paragraphs.mjs';
import { differenceIn, draw, sheetsOf } from './pictures.mjs';

const seed = seedOr(1);
const dir = mkdtempSync(join(tmpdir(), 'lines-'));
const WIDTH = 1500;
const HEIGHT = 1400;
/** What may be different in one paragraph, and the share of all pixels that may be. */
const MOST_PIXELS = 200;
const MOST_OF_ALL = 1 / 2000;
let chrome;
let program;

before(async () => {
  program = build('lines.drawing.trial.main', join(dir, 'trial'));
  chrome = await openChrome();
});
after(async () => {
  await chrome?.close();
  rmSync(dir, { recursive: true });
});

const KINDS = {
  ...NONE,
  languages: ['latin', 'greek', 'cyrillic', 'chinese', 'japanese', 'korean'],
  odd: true,
  spans: true,
  breaks: true,
  spaces: true,
  ligatures: true,
  spacing: true,
  aligns: true,
  paint: true,
};
/** A paragraph as our windows can draw it: they have no other forms of letters. */
function drawable(r) {
  const p = paragraphOf(r, KINDS);
  const looks = [p.look, ...p.parts.flatMap(({ open }) => open?.look ?? [])];
  for (const look of looks) look.forms = [];
  return p;
}

/**
 * Draws paragraphs in both, and counts the pixels that differ. Chrome can show one selection at a time, so those with one
 * have a page of their own.
 */
async function expectSame(t, list, r) {
  const laid = await chrome.layOut(list);
  const heights = new Map(list.map((p, i) => [p, laid[i].height]));
  const sizeOf = (p) => [p.width, heights.get(p)];
  const sheets = sheetsOf(list, sizeOf, WIDTH, HEIGHT, r);
  const pages = sheets.flatMap((sheet) =>
    sheet.some((p) => p.selected) ? sheet.map((p) => [p]) : [sheet]
  );
  const all = { different: 0, drawn: 0, count: 0, same: 0 };
  for (const page of pages) {
    const ours = decode(draw(program, page, WIDTH, HEIGHT));
    const theirs = decode(await chrome.draw(page, WIDTH, HEIGHT));
    for (const p of page) {
      const { different, drawn } = differenceIn(p.box, ours, theirs);
      all.different += different;
      all.drawn += drawn;
      all.count++;
      if (!different) all.same++;
      const what = `${different} of ${drawn} pixels in ${JSON.stringify(p)}`;
      assert.ok(different <= MOST_PIXELS, what);
    }
  }
  const { different, drawn, count, same } = all;
  const said = `${same} of ${count} are the same, and ${different} of ${drawn} pixels differ`;
  t.diagnostic(said);
  assert.ok(different <= drawn * MOST_OF_ALL, said);
}

test(`50 paragraphs with backgrounds and lines look as in Chrome, from seed ${seed}`, (t) => {
  const r = randomFrom(seed);
  return expectSame(
    t,
    Array.from({ length: 50 }, () => drawable(r)),
    r
  );
});

test(`30 selected texts look as in Chrome, from seed ${seed}`, (t) => {
  const r = randomFrom(seed + 1);
  const list = Array.from({ length: 30 }, () => {
    const p = drawable(r);
    // Nobody selects half of an emoji.
    const ends = [0, ...endsOf(textOf(p))];
    const [from, to] = [r.of(ends), r.of(ends)].sort((a, b) => a - b);
    const colors = r.of([
      { ground: [180, 215, 255], ink: [200, 30, 30] },
      { ground: [20, 60, 160], ink: [255, 255, 255] },
    ]);
    return { ...p, selected: { from, to, ...colors, isBefore: false } };
  });
  return expectSame(t, list, r);
});

test('words in Armenian and in six scripts of India look as in Chrome', (t) => {
  const texts = [
    'Ուսումնասիրություն և ուղղություն',
    'नमस्ते दुनिया, त्योहार की शुभकामनाएँ',
    'বিশ্বের প্রত্যেক ব্যক্তি স্বাধীন',
    'ਪੰਜਾਬੀ ਵਿੱਚ ਪ੍ਰਬੰਧ',
    'ગુજરાતી વ્યક્તિ અને સ્વતંત્રતા',
    'ଓଡ଼ିଆ ବ୍ୟକ୍ତି ଏବଂ ସ୍ୱାଧୀନତା',
    'നിങ്ങൾക്കും സ്വന്തം കുറിപ്പുകൾ ഉപയോഗിക്കുന്നു, പുതിയ മാറ്റം',
  ];
  const r = randomFrom(1);
  const plain = paragraphOf(r, NONE);
  const list = texts.flatMap((text) =>
    [
      [16, 400, 0],
      [32, 400, 0],
      [32, 700, 0],
      // The text of a document has a little less space between its letters, and no ligatures.
      [17, 400, -0.085],
    ].map(([size, weight, spacing]) => ({
      ...plain,
      width: 1000,
      look: {
        ...plain.look,
        ...{ family: 0, size, weight, spacing, italic: false, height: 1.5 },
        ...{ tabular: false, ligatures: spacing === 0, forms: [] },
      },
      parts: [{ text }],
      questions: [],
    }))
  );
  // A part of a word that is selected has another color than the rest of it.
  const colors = { ground: [180, 215, 255], ink: [200, 30, 30] };
  const chosen = list.slice(-2).map((p) => ({
    ...p,
    selected: { from: 3, to: 29, ...colors, isBefore: false },
  }));
  return expectSame(t, [...list, ...chosen], r);
});
