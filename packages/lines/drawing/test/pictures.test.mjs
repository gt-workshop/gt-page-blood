// Random paragraphs as pictures, in Chrome and in ours. A few pixels are different where a letter is right between two of the
// quarters of a pixel that letters can stand on. Each run has paragraphs of its own. To see those of another one again:
// LINES_SEED=<the seed that was printed> node --test packages/lines/drawing/test/pictures.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { decode } from '../../../../tools/compare/picture.mjs';
import { openChrome } from '../../native/test/chrome.mjs';
import { build, textOf } from '../../native/test/ours.mjs';
import {
  NONE,
  paragraphOf,
  randomFrom,
} from '../../native/test/paragraphs.mjs';
import { differenceIn, draw, sheetsOf } from './pictures.mjs';

const seed = Number(
  process.env.LINES_SEED ?? Math.floor(Math.random() * 2 ** 31)
);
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
  languages: ['latin', 'greek', 'cyrillic'],
  odd: true,
  spans: true,
  breaks: true,
  spaces: true,
  ligatures: true,
  spacing: true,
  aligns: true,
  paint: true,
};
/** A paragraph as our windows can draw it: they have no other forms of letters, and sizes in steps of a 64th of a point. */
function drawable(r) {
  const p = paragraphOf(r, KINDS);
  const looks = [p.look, ...p.parts.flatMap(({ open }) => open?.look ?? [])];
  for (const look of looks) {
    look.size = Math.round(look.size * 4) / 4;
    look.forms = [];
    if (look.family) look.italic = false;
  }
  return p;
}

/** Draws paragraphs in both, and counts the pixels that differ. In Chrome, those with a selection have a page for each. */
async function expectSame(t, list, r) {
  const laid = await chrome.layOut(list);
  const heights = new Map(list.map((p, i) => [p, laid[i].height]));
  const sizeOf = (p) => [p.width, heights.get(p)];
  const all = { different: 0, drawn: 0, count: 0, same: 0 };
  for (const sheet of sheetsOf(list, sizeOf, WIDTH, HEIGHT, r)) {
    const ours = decode(draw(program, sheet, WIDTH, HEIGHT));
    const isOne = !sheet.some((p) => p.selected);
    const theirs = isOne && decode(await chrome.draw(sheet, WIDTH, HEIGHT));
    for (const p of sheet) {
      const page = theirs || decode(await chrome.draw([p], WIDTH, HEIGHT));
      const { different, drawn } = differenceIn(p.box, ours, page);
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
    const ends = [0, 1].map(() => r.below(textOf(p).length + 1));
    const [from, to] = ends.sort((a, b) => a - b);
    const colors = r.of([
      { ground: [180, 215, 255], ink: [200, 30, 30] },
      { ground: [20, 60, 160], ink: [255, 255, 255] },
    ]);
    return { ...p, selected: { from, to, ...colors, isBefore: false } };
  });
  return expectSame(t, list, r);
});
