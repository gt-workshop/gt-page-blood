// Lets a person type, press keys and use the mouse in our view and in the original's, at random, and compares them after
// each step: the document, what is selected, and the page. That takes minutes in some browsers, so each has a file of its
// own beside this, and GitHub plays them on several machines.
import { describe, test } from 'node:test';
import { isGiven, seedsOr } from '../../../../tools/bloodjs/test/seeds.mts';
import { Chance } from '../../test/random.mjs';
import { open, start } from './browsers.mjs';
import { bundle } from './build.mjs';
import {
  Both,
  Broken,
  holding,
  holdLetter,
  scrollTo,
  use,
  writeForGood,
  writeOn,
} from './person.mjs';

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
/** How long one may take, in milliseconds. Most take less than two seconds, and long ones up to half a minute. */
const LONGEST = 120_000;

/** Edits one document at random. Some of them are longer than many windows, and ours leaves out what is far away. */
async function edit(browser, both, own) {
  const long = own % 5 === 0;
  await both.show({ seed: own, long });
  const deeds = deedsIn(browser.name);
  if (long) deeds.push('scroll', 'scroll', 'scroll');
  await use(both, new Chance(own), deeds, STEPS);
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
/** Whether a text that isn't code has a line break, as when somebody has deleted from there into a code block. */
const hasLines = ({ type, text, content = [] }) =>
  type !== 'code_block' && (text?.includes('\n') || content.some(hasLines));
/** Goes on typing before the program has what reads a pasted text. Between line breaks, that is a scene of its own. */
async function typeEarly(browser, both, own) {
  // The text comes before the letters in the original and after them in ours, so other blocks can get the elements of before.
  both.plain = withoutTraces;
  const c = new Chance(own);
  for (let i = 0; i < STEPS; i++) {
    if (!i || hasLines(JSON.parse(both.last.document)))
      await both.show({ json: PLAIN });
    await use(both, c, ['type', 'click', 'early', 'early'], 1);
  }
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
/** Many blocks. In a low window most of them are far away. */
const LONG = node(
  'doc',
  Array.from({ length: 80 }, (_, i) => text('paragraph', `${i} one two three`))
);
/** The same with an empty block after each. Whoever deletes one up to there keeps the element of the empty one. */
const WITH_GAPS = node(
  'doc',
  LONG.content.flatMap((block) => [block, node('paragraph')])
);
/** The same with an empty table, and a text after it that starts with a space. */
const WITH_TABLE = node('doc', [
  ...LONG.content,
  node('google_table', [
    node('google_row', [node('google_cell', [node('paragraph')])]),
  ]),
  text('paragraph', ' after'),
  ...LONG.content,
]);
/** What somebody writes at once or in several steps. */
const WAYS = {
  insert: [(page) => page.keyboard.insertText('two words')],
  compose: [
    (page) => writeOn(page, '水'),
    (page) => writeOn(page, '水曜'),
    (page) => writeForGood(page, '水曜日'),
  ],
};
/** Writes where the cursor is far above the window, and over what is selected from there on or up to there. */
async function writeFarAway(browser, both) {
  const click = (held = []) => [
    `a click with ${held}`,
    (page) => holding(page, held, () => page.mouse.click(60, 100)),
  ];
  const press = (key) => [key, (page) => page.keyboard.press(key)];
  const selections = [
    [LONG, scrollTo(400), click()],
    [LONG, scrollTo(400), click(), scrollTo(2000), click(['Shift'])],
    [LONG, scrollTo(2000), click(), scrollTo(400), click(['Shift'])],
    [
      WITH_GAPS,
      scrollTo(2000),
      click(),
      press('Home'),
      press('Shift+ArrowDown'),
    ],
    [
      WITH_GAPS,
      scrollTo(2047),
      click(),
      press('Home'),
      press('Shift+ArrowDown'),
    ],
  ];
  const canWrite = OTHERS[browser.name]?.includes('compose');
  for (const way of canWrite ? ['insert', 'compose'] : ['insert'])
    for (const [json, ...deeds] of selections) {
      await both.show({ json, long: true });
      for (const deed of [...deeds, scrollTo(3000)])
        await both.do(...deed, 500);
      for (const write of WAYS[way]) await both.do(way, write, 300);
    }
}
/**
 * Clicks elsewhere while an input method still has a word, scrolls away, and only then is done with it. The view has left the
 * word with the click, but Chrome goes on. It counts the letters before the word that are laid out, writes it for good, and
 * puts the cursor behind it by that number.
 */
async function leaveWord(browser, both) {
  if (!OTHERS[browser.name]?.includes('compose')) return;
  const click = ['a click', (page) => page.mouse.click(60, 100)];
  await both.show({ json: LONG, long: true });
  await both.do(...scrollTo(400), 500);
  await both.do(...click, 500);
  await both.do('writing', (page) => writeOn(page, 'にほんご'), 300);
  await both.do(...scrollTo(1000), 500);
  await both.do(...click, 500);
  await both.do(...scrollTo(3000), 500);
  await both.do('the word', (page) => writeForGood(page, '日本語'), 300);
}
/**
 * Takes back the only letter of a table. Chrome tidies the texts of all blocks up to there then, and takes out those of
 * blocks that it hasn't laid out.
 */
async function emptyTable(browser, both) {
  const ways = [
    [
      (page) => page.keyboard.type('x'),
      (page) => page.keyboard.press('Backspace'),
    ],
  ];
  if (OTHERS[browser.name]?.includes('compose'))
    ways.push([(page) => writeOn(page, '水'), (page) => writeOn(page, '')]);
  for (const [write, takeBack] of ways) {
    await both.show({ json: WITH_TABLE, long: true });
    await both.do('a click into the table', (page) => page.click('td'), 500);
    await both.do('a letter', write, 300);
    await both.do('taking it back', takeBack, 300);
  }
}
/**
 * Lets the browser make everything bold. It takes each text out of its block for that, to put it into another element, also
 * where nothing is laid out.
 */
async function makeBold(_, both) {
  await both.show({ json: LONG, long: true });
  await both.do(...scrollTo(2000), 500);
  const ask = (act) => (page) => page.evaluate(act);
  const all = () =>
    getSelection().selectAllChildren(document.querySelector('.ProseMirror'));
  await both.do('selecting all', ask(all), 500);
  const bold = () => document.execCommand('bold');
  await both.do("the browser's own bold", ask(bold), 500);
}
/**
 * Holds a letter right after scrolling. Until something else happens, no block above it may be left out: on a Mac, somebody
 * may be choosing another letter for it, and the system finds its place by the number of letters before it.
 */
async function holdAfterScrolling(_, both) {
  const look = (page) => page.evaluate(() => window.tests.laidOutAbove());
  await both.show({ json: LONG, long: true });
  await both.do(...scrollTo(2000), 500);
  await both.do('holding a letter right after scrolling', async (page) => {
    const seen = [];
    const wait = async () => {
      await page.evaluate(() => window.tests.pass(500));
      seen.push(await look(page));
    };
    await page.evaluate(() => window.tests.scroll(3000));
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await page.mouse.click(60, 100);
    await holdLetter(page, async () => {
      seen.push(await look(page));
      await wait();
    });
    await wait();
    return new Set(seen).size === 1 ? 'nothing came or went' : seen;
  });
  const before = await look(both.pages[0]);
  await both.do('typing', (page) => page.keyboard.type('x'), 500);
  const after = await look(both.pages[0]);
  if (before === after) throw new Error(`Nobody has left out any of ${after}`);
}
/** Edits documents until none is left, and notes those that didn't come out the same. */
async function editAll(browser, script, seeds, found, edit) {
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
async function compare(browser, script, documents, edit) {
  const seeds = seedsOr(2, documents);
  const count = seeds.length;
  const found = { broken: [], once: [], wrong: [] };
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, count) }, () =>
      editAll(browser, script, seeds, found, edit)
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
/** All of that in one browser. */
export async function editIn(name) {
  if (!names.includes(name)) {
    test(name, { skip: `BROWSERS=${name} plays it` });
    return;
  }
  // Once for all tests, because Chrome takes a quarter of a minute to close.
  const browser = await start(name);
  const script = await bundle('person.mjs');
  const play = (what, documents, edit) =>
    test(`${name}, ${what}`, () => compare(browser, script, documents, edit));
  describe('a person at random', () => {
    const few = DOCUMENTS / 4;
    play('anything', DOCUMENTS, edit);
    play('typing before a paste is there', few, typeEarly);
    play(
      'typing between line breaks before a paste is there',
      few / 2,
      typeInLines
    );
    play('going on before a drop is there', few, dropEarly);
    play('typing while marks come', 1, typeAmongMarks);
    play("writing where it's far away", 1, writeFarAway);
    play('a word that is done once it is far away', 1, leaveWord);
    play('taking back the only letter of a table', 1, emptyTable);
    play("making everything bold where it's far away", 1, makeBold);
    if (name === 'chrome') play('holding a letter', 1, holdAfterScrolling);
  });
}
