// Random points in random documents: the element that the mouse is on has to be the one that Chrome says, and the position
// in the document the one that ProseMirror finds there.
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
/** Whether the point is at what comes before a position or after it. */
const SIDES = ['before', 'anywhere', 'after'];
/** What is asked about each point, and how the answers are written. */
const ASKED = {
  /** The element, and the mark around it. */
  elements: (found) => `${word(found?.[0])}, in ${word(found?.[1])}`,
  hits: (found) =>
    found
      ? `${found[0]} ${SIDES[found[2] + 1]}, in the node at ${found[1]}`
      : 'nothing',
};
/** So many of a thousand points can be wrong by one pixel of the screen, as at the edge of a text with a line under it. */
const SEAMS = 10;
/** So many can be wrong by more, as around marks that hold an object without a text. */
const MISSES = 1;

/** What is wrong with the points in one document, and how many of them are only right for the next pixel. */
function comparePoints(what, { seed, question, theirs }, ours) {
  const wrong = [];
  let seams = 0;
  // Each point comes with the four pixels beside it.
  for (let i = 0; i < theirs[what].length; i += 5) {
    const [own, ...ownNear] = ours[what].slice(i, i + 5).map(ASKED[what]);
    const [their, ...theirNear] = theirs[what].slice(i, i + 5).map(ASKED[what]);
    if (own === their || theirs[what][i] === false) continue;
    if (theirNear.includes(own) || ownNear.includes(their)) seams++;
    else
      wrong.push(
        `SEED=${seed} at ${question.points[i]}: ${own} and not ${their}, on ${word(theirs.elements[i]?.[0])}`
      );
  }
  return { wrong, seams };
}

/** The same documents in both, with the same points. */
async function play(kind, scale) {
  const program = build();
  const chrome = await openChrome(scale);
  try {
    const page = await chrome.open();
    const asked = [];
    for (let i = 0; i < COUNT; i++) {
      const own = (seed + i * 7919) >>> 0;
      const [question, places] = await chrome.show(page, own, kind);
      const { elements, hits, ...where } = await page.evaluate(
        ([own, count]) => globalThis.tests.pointAt(own, count),
        [own, POINTS]
      );
      const { bars, width } = places;
      asked.push({
        seed: own,
        question: { ...question, ...where, bars, room: width, scale },
        places,
        theirs: { elements, hits },
      });
    }
    const answers = await ask(
      program,
      asked.map(({ question }) => question)
    );
    return asked.map((one, i) => ({ ...one, ours: answers[i] }));
  } finally {
    await chrome.close();
    rmSync(program.dir, { recursive: true });
  }
}

/** Says what is wrong with the answers to one question about all points. */
function check(what, played) {
  const all = played.map((one) => comparePoints(what, one, one.ours));
  const wrong = all.flatMap((one) => one.wrong);
  const count =
    played.reduce((sum, { theirs }) => sum + theirs[what].length, 0) / 5;
  const seams = all.reduce((sum, one) => sum + one.seams, 0);
  console.log(`${what}: ${count} points, ${seams} of them wrong by a pixel`);
  const most = Number(process.env.SHOW ?? 20);
  if (wrong.length > (COUNT > 1 ? (count * MISSES) / 1000 : 0))
    throw new Error(
      `${wrong.length} of ${count} points:\n${wrong.slice(0, most).join('\n')}`
    );
  if (COUNT > 1 && seams > (count * SEAMS) / 1000)
    throw new Error('Too many are wrong by a pixel');
}

for (const [name, kind] of [
  ['documents', 'random'],
  ['tables', 'tables'],
])
  test(`random points in random ${name}`, { timeout: 600_000 }, async (t) => {
    const scale = process.env.SCALE ? Number(process.env.SCALE) : 2;
    const played = await play(kind, scale);
    // Whether everything is in the same place is what the other tests are for.
    const same = played.filter(
      ({ ours, places }) => !compare(ours, places).length
    );
    console.log(`${same.length} of ${COUNT} documents are laid out the same`);
    if (COUNT > 1 && same.length < COUNT / 4)
      throw new Error('Most documents are laid out in another way');
    await t.test('elements', () => check('elements', same));
    await t.test('positions', () => check('hits', same));
  });
