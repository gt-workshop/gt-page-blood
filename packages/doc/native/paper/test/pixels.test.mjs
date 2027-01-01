// Random documents as pictures, in Chrome with the original's view and in ours. PICTURES=folder keeps them there, with what
// differs in red.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { seedsOr } from '../../../../../tools/bloodjs/test/seeds.mts';
import { decode, encode } from '../../../../../tools/compare/picture.mjs';
import { openChrome } from './chrome.mjs';
import { ask, build } from './ours.mjs';

const seeds = seedsOr(1, 40);
const SCALE = 2;
/** So much of 255 can a color be another one, as at the edge of a letter. */
const FAINT = 24;
/**
 * So many pixels can be different in one document, and so many in each of them on average. Most are in emoji that are small
 * or slanted, since CoreText puts those up to a pixel further to the right than Chrome does: up to 170 in each. A letter
 * that stands right between two of the places that letters can have brings 30 to 70, and the round corners of a callout 14.
 * In 520 documents the most were 174 in one, and 5 on average.
 */
const MOST = 400;
const USUAL = 30;

const AROUND = ':is(body, div:not(.ProseMirror, .ProseMirror *))';
/** As in the program's pictures: what is around the document has one color, pictures stay empty, and no cursor is there. */
const PLAIN = `
  ${AROUND} {
    background: #fff !important;
    border-color: transparent !important;
    box-shadow: none !important;
  }
  [data-theme='dark'] ${AROUND} { background: #000 !important }
  img { object-position: -9999px !important }
  .ProseMirror { caret-color: transparent !important }`;

/** What Chrome shows for each seed, and what to ask our program, which puts its pictures into the folder. */
async function shownInChrome(chrome, folder) {
  const page = await chrome.open();
  await page.addStyleTag({ content: PLAIN });
  const all = [];
  for (const seed of seeds) {
    const [question, { bars, width }] = await chrome.show(
      page,
      seed,
      'pictured'
    );
    const picture = join(folder, `${seed}-ours.png`);
    all.push({
      seed,
      question: { ...question, bars, room: width, scale: SCALE, picture },
      theirs: await chrome.picture(),
      exceptions: await page.evaluate(() => globalThis.tests.exceptions()),
    });
  }
  return all;
}

/** Counts the pixels that are of another color than they can be, and those that show something. Gives a picture of it too. */
function compare(ours, theirs, { dark }, exceptions) {
  const { width, height } = theirs;
  const ground = dark ? [0, 0, 0] : [255, 255, 255];
  const pixels = Buffer.alloc(width * height * 4, 255);
  let [different, drawn] = [0, 0];
  const isFar = (a, i, b, j, off = FAINT) =>
    [0, 1, 2].some((c) => Math.abs(a[i + c] - b[j + c]) > off);
  const allowed = (x, y) =>
    exceptions
      .filter(
        ([left, top, right, bottom]) =>
          x >= left && x < right && y >= top && y < bottom
      )
      .reduce((most, [, , , , off]) => Math.max(most, off), FAINT);
  for (let at = 0; at < pixels.length; at += 4) {
    if (isFar(theirs.pixels, at, ground, 0)) drawn++;
    const [x, y] = [(at / 4) % width, Math.floor(at / 4 / width)];
    if (
      isFar(ours.pixels, at, theirs.pixels, at) &&
      isFar(ours.pixels, at, theirs.pixels, at, allowed(x / SCALE, y / SCALE))
    ) {
      different++;
      pixels.set([230, 0, 40], at);
    } else
      for (let c = 0; c < 3; c++)
        pixels[at + c] = 255 - ((255 - ours.pixels[at + c]) >> 2);
  }
  return { different, drawn, picture: { width, height, pixels } };
}

test('documents look as in Chrome', { timeout: 600_000 }, async (t) => {
  const program = build();
  const chrome = await openChrome(SCALE);
  const folder = process.env.PICTURES ?? join(program.dir, 'pictures');
  mkdirSync(folder, { recursive: true });
  try {
    const shown = await shownInChrome(chrome, folder);
    const answers = await ask(
      program,
      shown.map(({ question }) => question)
    );
    const all = shown.map(({ seed, question, theirs, exceptions }, i) => {
      assert.equal(answers[i].wrong, undefined, `SEED=${seed}`);
      const ours = decode(readFileSync(question.picture));
      const found = compare(ours, decode(theirs), question, exceptions);
      if (process.env.PICTURES) {
        const differs = encode(found.picture);
        writeFileSync(join(folder, `${seed}-chrome.png`), theirs);
        writeFileSync(join(folder, `${seed}-differs.png`), differs);
      }
      return { seed, different: found.different, drawn: found.drawn };
    });
    const sum = (what) => all.reduce((n, one) => n + one[what], 0);
    const same = all.filter((one) => !one.different).length;
    const said = `${same} of ${all.length} are the same, and ${sum('different')} of ${sum('drawn')} pixels differ`;
    t.diagnostic(said);
    const most = all.filter((one) => one.different > MOST);
    assert.deepEqual(most, [], 'these have other pixels');
    assert.ok(sum('different') <= USUAL * all.length, said);
  } finally {
    await chrome.close();
    rmSync(program.dir, { recursive: true });
  }
});
