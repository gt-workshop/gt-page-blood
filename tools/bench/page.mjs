// What somebody does with a page in a browser, and how long that takes. Each run has a profile of its own, and a new browser
// for opening and for opening again.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const from = (path) =>
  createRequire(fileURLToPath(new URL(`../../${path}`, import.meta.url)));
const { chromium } = from('apps/web/package.json')('playwright-core');
const { grade } = from('apps/page/package.json')('gt-grader');

const EDITOR = '.ProseMirror[contenteditable=true]';
/** A thousand words, in which some sentences have something to improve. */
const PROSE = Array.from({ length: 100 }, (_, i) =>
  i % 10 === 0
    ? 'The report was quickly reviewed by the committee. We wrote.'
    : `The team recorded sample ${100000 + i} before the next morning meeting.`
).join(' ');
/** Its last letter completes another adverb, so that an answer about the text before it doesn't count. */
const EDIT = ' We revised this paragraph carefully';

/** What the page has to say about a text once it is graded. */
function expected(text) {
  const { counts, score, issues } = grade(text);
  return {
    words: `${counts.words.toLocaleString('en-US')} words`,
    score: String(score),
    issues: String(issues.length),
    adverbs: issues
      .filter(({ type }) => type === 'english.adverb')
      .map(({ range }) => text.slice(range.start, range.end)),
  };
}
const BEFORE = expected(PROSE);
const AFTER = expected(PROSE + EDIT);
assert.equal(AFTER.adverbs.at(-1), 'carefully');

/** One run: a new profile, a first draft, and the same draft in a new browser. */
export async function measure(url) {
  const profile = await mkdtemp(join(tmpdir(), 'gt-page-bench-'));
  try {
    const first = await open(profile, url, async (page) => {
      assert.equal(await textOf(page), '', 'A new profile has a blank page');
      const times = await write(page);
      await checkWork(page);
      return times;
    });
    const again = await open(profile, url, async (page) => {
      assert.equal(
        await textOf(page),
        PROSE + EDIT,
        'The draft is there again'
      );
      await untilGraded(page, AFTER);
    });
    const { took: coldStart, inPage: opening, ...times } = first;
    return { ...times, coldStart, opening, reopen: again.took };
  } finally {
    await rm(profile, { force: true, recursive: true, maxRetries: 3 });
  }
}

/** Starts a browser and waits until the page can be edited. Gives how long that took, with what `use` gives. */
async function open(profile, url, use) {
  const started = performance.now();
  const browser = await chromium.launchPersistentContext(profile, {
    channel: 'chrome',
    headless: true,
    viewport: { width: 1280, height: 800 },
  });
  try {
    const [page] = browser.pages();
    page.setDefaultTimeout(15_000);
    await page.goto(url, { waitUntil: 'commit' });
    const ready = await page.waitForFunction((query) => {
      const editor = document.querySelector(query);
      return editor?.isContentEditable && editor.offsetHeight > 0
        ? { ms: performance.now() }
        : undefined;
    }, EDITOR);
    const took = performance.now() - started;
    const { ms: inPage } = await ready.jsonValue();
    return { took, inPage, ...(await use(page)) };
  } finally {
    await browser.close();
  }
}

const textOf = (page) => page.locator(EDITOR).textContent();

/** Inserts the text, waits for its grade, types the edit and waits again. */
async function write(page) {
  await page.locator(EDITOR).focus();
  await page.locator(EDITOR).evaluate(watchKeys);
  await page.keyboard.insertText(PROSE);
  const initialGrade = await untilGraded(page, BEFORE);
  await page.keyboard.type(EDIT, { delay: 20 });
  const regrade = await untilGraded(page, AFTER);
  // A grade can be there before the timer of the last frame.
  const seen = await page.waitForFunction(() => {
    const { keys } = window.bench;
    return keys.every(({ done }) => done !== undefined) && keys;
  });
  const keys = await seen.jsonValue();
  assert.equal(keys.length, EDIT.length, 'Every key has a time');
  assert.equal(await textOf(page), PROSE + EDIT);
  return {
    initialGrade,
    regrade,
    typing: keys.map(({ down, done }) => done - down),
    keyToInput: keys.map(({ down, input }) => input - down),
    inputToFrame: keys.map(({ input, frame }) => frame - input),
    frameToTask: keys.map(({ frame, done }) => done - frame),
  };
}

/**
 * Writes down in the page when a key goes down, when its letter is in the text, when the next frame begins, and when that
 * is over, which is about when it can be seen. So the time between the test and the browser doesn't count.
 */
function watchKeys(editor) {
  const bench = (window.bench = { keys: [], last: 0 });
  let down;
  const on = (name, act) => editor.addEventListener(name, act, true);
  on('keydown', () => (down = performance.now()));
  on('beforeinput', () => (bench.last = performance.now()));
  on('input', () => {
    if (down === undefined) return;
    const key = { down, input: performance.now() };
    down = undefined;
    bench.keys.push(key);
    requestAnimationFrame(() => {
      key.frame = performance.now();
      setTimeout(() => (key.done = performance.now()), 0);
    });
  });
}

/** Waits for the grade of a text with all its marks. Gives the time since the last edit. */
async function untilGraded(page, report) {
  const seen = await page.waitForFunction(
    ({ words, score, issues, adverbs }) => {
      const read = (query) => document.querySelector(query)?.textContent;
      const marks = document.querySelectorAll(
        '.ProseMirror [class~="gt-english.adverb"]'
      );
      const isThere =
        read('.word-count') === words &&
        read('.grade-compact') === score &&
        read('.writing .tally') === issues &&
        marks.length === adverbs.length &&
        adverbs.every((word, i) => marks[i].textContent === word);
      if (isThere) return { ms: performance.now() - (window.bench?.last ?? 0) };
    },
    report
  );
  return (await seen.jsonValue()).ms;
}

/** A page that grades without its worker, or that asks somebody else for something, isn't what people get. */
async function checkWork(page) {
  assert.ok(
    page.workers().some((worker) => /worker-[\w-]+\.js$/.test(worker.url())),
    'The worker that grades has not started'
  );
  const asked = await page.evaluate(() =>
    performance.getEntriesByType('resource').map(({ name }) => name)
  );
  const { origin } = new URL(page.url());
  const others = asked.filter(
    (url) => /^https?:/.test(url) && new URL(url).origin !== origin
  );
  assert.deepEqual(others, [], 'The page needs nobody else');
}
