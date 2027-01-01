// Random points in random documents: the element that the mouse is on has to be the one that Chrome says.
import { test } from 'node:test';
import { rmSync } from 'node:fs';
import { openChrome } from './chrome.mjs';
import { ask, build } from './ours.mjs';
import { compare } from './compare.mjs';

const seed = Number(process.env.SEED ?? Math.floor(Math.random() * 2 ** 32));
const COUNT = process.env.SEED ? 1 : 150 * Number(process.env.TIMES ?? 1);
/** So many points in each document. */
const POINTS = 60;
console.log(`SEED=${seed}`);

/** ProseMirror only adds this once the selection changes, and ours has no elements of their own for the other two. */
const LEFT_OUT = new Set(['', 'ProseMirror-selectednode']);
const TAGS = { s: 'span', u: 'span' };
/** An element in words. The order of its classes doesn't matter. */
function word(named) {
  if (!named) return 'nothing';
  const [tag, classes, at] = named;
  const all = new Set(classes.split(' ')).difference(LEFT_OUT);
  return `${[TAGS[tag] ?? tag, ...[...all].toSorted()].join('.')} at ${at}`;
}

/** What an element and the mark around it are called together. */
const both = (found) => `${word(found?.[0])}, in ${word(found?.[1])}`;
/** So many of a thousand points can be wrong by one pixel of the screen, as at the edge of a text with a line under it. */
const SEAMS = 10;
/** So many can be wrong by more, as around marks that hold an object without a text. */
const MISSES = 1;

/** What is wrong with the points in one document, and how many of them are only right for the next pixel. */
function compareElements({ seed, question, elements }, answers) {
  const wrong = [];
  let seams = 0;
  // Each point comes with the four pixels beside it.
  for (let i = 0; i < elements.length; i += 5) {
    const [ours, ...oursNear] = answers.slice(i, i + 5).map(both);
    const [theirs, ...theirsNear] = elements.slice(i, i + 5).map(both);
    if (ours === theirs) continue;
    if (theirsNear.includes(ours) || oursNear.includes(theirs)) seams++;
    else
      wrong.push(
        `SEED=${seed} at ${question.points[i]}: ${ours} and not ${theirs}`
      );
  }
  return { wrong, seams };
}

test('random points', { timeout: 600_000 }, async () => {
  const scale = process.env.SCALE ? Number(process.env.SCALE) : 2;
  const chrome = await openChrome(scale);
  const program = build();
  try {
    const page = await chrome.open();
    const asked = [];
    for (let i = 0; i < COUNT; i++) {
      const own = (seed + i * 7919) >>> 0;
      const [question, places] = await chrome.show(page, own);
      const { elements, ...where } = await page.evaluate(
        ([own, count]) => globalThis.tests.pointAt(own, count),
        [own, POINTS]
      );
      const all = { ...question, ...where, bars: places.bars, scale };
      asked.push({ seed: own, question: all, places, elements });
    }
    const answers = await ask(
      program,
      asked.map(({ question }) => question)
    );
    // Whether everything is in the same place is what drawn.test.mjs is for.
    const same = asked.filter((_, i) => {
      answers[i].isSame = !compare(answers[i], asked[i].places).length;
      return answers[i].isSame;
    });
    const ours = answers.filter(({ isSame }) => isSame);
    const all = same.map((one, i) => compareElements(one, ours[i].elements));
    const wrong = all.flatMap((one) => one.wrong);
    const count =
      same.reduce((sum, { elements }) => sum + elements.length, 0) / 5;
    const seams = all.reduce((sum, one) => sum + one.seams, 0);
    console.log(
      `${count} points in ${same.length} of ${COUNT} documents, ${seams} of them wrong by a pixel`
    );
    if (COUNT > 1 && same.length < COUNT / 4)
      throw new Error('Most documents are laid out in another way');
    if (COUNT > 1 && seams > (count * SEAMS) / 1000)
      throw new Error('Too many are wrong by a pixel');
    if (wrong.length <= (COUNT > 1 ? (count * MISSES) / 1000 : 0)) return;
    const most = Number(process.env.SHOW ?? 20);
    throw new Error(
      `${wrong.length} of ${count} points:\n${wrong.slice(0, most).join('\n')}`
    );
  } finally {
    await chrome.close();
    rmSync(program.dir, { recursive: true });
  }
});
