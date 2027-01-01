// Lets a person type, press keys and use the mouse in our view and in the original's, at random, and compares them after
// each step: the document, what is selected, and the page.
import { describe, test } from 'node:test';
import { isGiven, seedsOr } from '../../../../tools/bloodjs/test/seeds.mts';
import { Chance } from '../../test/random.mjs';
import { open, start } from './browsers.mjs';
import { bundle } from './build.mjs';
import { Both, Broken, use } from './person.mjs';

const { BROWSERS, CI } = process.env;
/** GitHub plays all of these in each check. That takes minutes, so elsewhere it's Chrome alone, unless SEED says what to play. */
const usual = CI || isGiven ? 'chrome,android,firefox,webkit,iphone' : 'chrome';
const names = (BROWSERS ?? usual).split(',');
/** What people do everywhere, and what they only do in some browsers. Chrome alone lets a test use an input method. */
const DEEDS =
  'type,type,type,key,key,key,key,click,click,copy,paste,drag,move,drop,insert,correct,format,mark,allow'.split(
    ','
  );
const OTHERS = {
  chrome: ['compose', 'compose'],
  android: ['compose', 'compose', 'compose', 'tap', 'tap'],
  iphone: ['tap', 'tap'],
};
const deedsIn = (name) =>
  process.env.DEEDS?.split(',') ?? [...DEEDS, ...(OTHERS[name] ?? [])];
/** How many documents there are, how many at a time, and how much is done to each. */
const [DOCUMENTS, AT_ONCE, STEPS] = [80, 4, 20];
/** How long one may take, in milliseconds. Most take less than two seconds. */
const LONGEST = 60_000;

const script = await bundle('person.mjs');
/** Edits one document at random. */
async function edit(browser, both, own) {
  await both.show({ seed: own });
  await use(both, new Chance(own), deedsIn(browser.name), STEPS);
}
const node = (type, content, attrs) => ({ type, content, attrs });
const text = (type, text, attrs) => node(type, [{ type: 'text', text }], attrs);
/** A document without marks: what somebody types looks like the text before it, which isn't there yet in ours. */
const PLAIN = node('doc', [
  text('heading', 'Title', { level: 1 }),
  text('paragraph', 'one two three'),
  node('paragraph'),
  node('bullet_list', [
    node('list_item', [text('paragraph', 'first')]),
    node('list_item', [node('paragraph')]),
  ]),
  node('blockquote', [text('paragraph', 'quote')]),
  text('code_block', 'some code'),
]);
/** What the element of a block has left once the block is no longer selected, which changes nothing. */
const withoutTraces = (text) => text.replaceAll(' class=""', '');
/** Goes on typing before the program has what reads a pasted text. */
async function typeEarly(browser, both, own) {
  // The text comes before the letters in the original and after them in ours, so other blocks can get the elements of before.
  both.plain = withoutTraces;
  await both.show({ json: PLAIN });
  const deeds = ['type', 'click', 'early', 'early'];
  await use(both, new Chance(own), deeds, STEPS);
}
const LINES = node('doc', [
  text('paragraph', 'first line\nsecond line\nthird line'),
  text('paragraph', 'after'),
]);
/**
 * Does that in a text with line breaks. Where somebody types, the view reads the whole text from the page, with a space
 * for each of them. In the original, the pasted text has already cut off a part of it then, which keeps its own. That
 * would change what the next click hits, so every scene gets a new document.
 */
async function typeInLines(browser, both, own) {
  both.plain = (text) =>
    text.replace(/\n(<br class="ProseMirror-trailingBreak">)?|\\n/g, ' ');
  const c = new Chance(own);
  for (let i = 0; i < STEPS / 2; i++) {
    await both.show({ json: LINES });
    await use(both, c, ['click'], 1);
    await use(both, c, ['early'], 1);
  }
}
/** Drops something before the program has what reads it, while somebody writes, goes on or leaves. */
async function dropEarly(browser, both, own) {
  // Only the original selects every node that was dropped.
  both.plain = withoutTraces;
  await both.show({ json: PLAIN });
  const deeds = ['drop, type', 'drop, leave'];
  if (OTHERS[browser.name]?.includes('compose'))
    deeds.push('drop, write', 'write, drop');
  await use(both, new Chance(own), deeds, STEPS);
}
const ISSUE = { $: 'Issue', name: 'review.passage', color: '#f00' };
const COMMENT = { $: 'Comment', id: '1' };
/**
 * Types into a text that gets its marks right before that, and another one right after it. Chrome writes the attribute
 * `style` behind those that an element has when somebody asks for it, so reading the page must not ask.
 */
async function typeAmongMarks(_, both) {
  await both.show({ json: PLAIN });
  await both.do('typing while marks come', async (page) => {
    const mark = (...looks) =>
      page.evaluate((looks) => window.tests.markSecond(looks), looks);
    await page.click('.ProseMirror > p');
    await mark(ISSUE);
    await page.keyboard.type('x');
    await mark(ISSUE, COMMENT);
  });
}
/** Edits documents until none is left, and notes those that didn't come out the same. */
async function editAll(browser, seeds, found, edit) {
  let both = await Both.open(browser, open, script);
  /** Edits a document, and gives what was wrong with it. Pages in which something was wrong aren't used again. */
  const attempt = async (own) => {
    try {
      await both.inTime(edit(browser, both, own), LONGEST);
    } catch (error) {
      await both.close();
      both = await Both.open(browser, open, script);
      return error;
    }
  };
  while (seeds.length) {
    const own = seeds.shift();
    const error = await attempt(own);
    if (!error) continue;
    const isBroken = error instanceof Broken;
    // When the computer is busy, one of both pages can be so late that something else comes out.
    const list = isBroken
      ? found.broken
      : (await attempt(own))
        ? found.wrong
        : found.once;
    list.push(`SEED=${own}\n${error.message}`);
  }
  await both.close();
}
/** Edits this many random documents in both, and tells what came out differently. */
async function compare(name, documents, edit) {
  const browser = await start(name);
  const seeds = seedsOr(2, documents);
  const count = seeds.length;
  const found = { broken: [], once: [], wrong: [] };
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, count) }, () =>
      editAll(browser, seeds, found, edit)
    )
  );
  const { broken, once, wrong } = found;
  if (broken.length)
    console.log(
      `The original broke in ${broken.length} documents:\n${broken.join('\n\n')}`
    );
  if (once.length)
    console.log(
      `${once.length} documents differed only once:\n${once.join('\n\n')}`
    );
  if (wrong.length)
    throw new Error(
      `${wrong.length} of ${count} documents:\n${wrong.join('\n\n')}`
    );
}
describe('a person at random', () => {
  for (const name of names) {
    test(name, () => compare(name, DOCUMENTS, edit));
    test(`${name}, typing before a paste is there`, () =>
      compare(name, Math.ceil(DOCUMENTS / 4), typeEarly));
    test(`${name}, typing between line breaks before a paste is there`, () =>
      compare(name, Math.ceil(DOCUMENTS / 8), typeInLines));
    test(`${name}, going on before a drop is there`, () =>
      compare(name, Math.ceil(DOCUMENTS / 4), dropEarly));
    test(`${name}, typing while marks come`, () =>
      compare(name, 1, typeAmongMarks));
  }
});
