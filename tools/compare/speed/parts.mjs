// What is measured, and how. Each part gives numbers by their names, and is taken several times.
import { few, library } from '../documents.mjs';
import { store } from '../page/store.mjs';
import { SYSTEMS } from '../systems.mjs';
import { Line } from './line.mjs';
import { record } from './trace.mjs';
import { story } from './story.mjs';

const LONG = 100_000;
const EDITOR = '.ProseMirror[contenteditable="true"]';
/** What somebody types, with words that the writing checks have something to say about. */
const TYPED = ' and the others quickly went on with it';
const PAUSE = 60;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Goes on for a while, in which a long document gets what nobody sees yet, and notes when that is over. */
async function rest(page) {
  await sleep(3000);
  await page.evaluate(() => performance.mark('rest ends'));
}
/** The work after a mark until then. */
function workAfter(trace, mark) {
  const { main, longest } = trace.work(mark, 'rest ends');
  return { 'work after it': main, 'longest block after it': longest };
}

/** Helps in the page, before anything else runs. */
function helper() {
  /** Looks once in every frame until something is there, and marks the moment at which that frame has been drawn. */
  window.__until = (name, isThere) =>
    new Promise((resolve) => {
      function look() {
        if (!isThere()) return requestAnimationFrame(look);
        window.__drawn(() => {
          performance.mark(name);
          resolve();
        });
      }
      look();
    });
  /** Calls back when the work for this frame is over. */
  window.__drawn = (callback) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = callback;
    port2.postMessage(0);
  };
}

/** Types a letter as soon as there is an editor, and says when the letter is there. */
function beginTyping(EDITOR) {
  const letters = () =>
    document.querySelector(EDITOR)?.firstElementChild?.textContent.split('q')
      .length;
  window
    .__until('editor', () => document.querySelector(EDITOR)?.offsetHeight)
    .then(() => {
      const before = letters();
      document.querySelector(EDITOR).focus();
      window.__type();
      window
        .__until('first letter', () => letters() > before)
        .then(window.__done);
    });
}

/** The window of a computer, or the screen of one of the `DEVICES` in ../devices.mjs. */
const windowOn = (device) => {
  const [width, height] = device?.size ?? [1280, 800];
  return {
    viewport: { width, height },
    locale: 'en-US',
    ...(device && {
      ...{ isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
      userAgent: SYSTEMS[device.system].userAgent,
    }),
  };
};

/** A new tab. On a device, the processor does everything that the page asks of it so many times slower. */
async function openTab(context, device) {
  const page = await context.newPage();
  if (device) {
    const devtools = await context.newCDPSession(page);
    await devtools.send('Emulation.setCPUThrottlingRate', {
      rate: device.slower,
    });
  }
  return page;
}

/** A page with a storage of its own, which may be filled. */
async function open({ browser, front, device }, documents, settings) {
  const context = await browser.newContext(windowOn(device));
  return openIn(context, { front, device }, documents, settings);
}
async function openIn(context, { front, device }, documents, settings = {}) {
  const page = await openTab(context, device);
  if (documents) {
    await page.goto(`${front.url}/nothing-here-yet`);
    await page.evaluate(store, {
      settings,
      raw: {},
      session: {},
      documents,
      versions: [],
      rules: [],
    });
  }
  await context.addInitScript(helper);
  return { context, page };
}

/** Goes to the editor and types the first letter. */
async function visit(page, front) {
  const { promise, resolve } = Promise.withResolvers();
  page.__done = resolve;
  await page.goto(front.url, { waitUntil: 'commit' });
  await promise;
}
/** Every tab types a letter from now on, once it shows an editor. */
async function prepareVisits(context) {
  await context.exposeBinding('__type', ({ page }) => page.keyboard.press('q'));
  await context.exposeBinding('__done', ({ page }) => page.__done());
  await context.addInitScript(beginTyping, EDITOR);
}
async function visited(page, trace) {
  const painted = await page.evaluate(
    () => performance.getEntriesByName('first-contentful-paint')[0]?.startTime
  );
  const from = 'navigationStart';
  const { main, longest } = trace.work(from, 'first letter');
  return {
    'until something is shown': painted,
    'until the first letter is typed': trace.between(from, 'first letter'),
    'work until then': main,
    'longest block until then': longest,
  };
}
const sum = (list) => list.reduce((all, { bytes }) => all + bytes, 0);

async function firstVisit({ browser, front, device }, line = device?.line) {
  const { context, page } = await open({ browser, front, device });
  await prepareVisits(context);
  front.sent.length = 0;
  front.line = line && new Line(line);
  const { trace } = await record(browser, () => visit(page, front));
  front.line = undefined;
  const numbers = await visited(page, trace);
  if (!line) {
    await sleep(1500);
    const { sent } = front;
    const of = (kind) => sum(sent.filter((one) => one.kind === kind));
    numbers.requests = sent.length;
    numbers['bytes'] = sum(sent);
    for (const kind of ['page', 'scripts', 'styles', 'fonts', 'other'])
      numbers[`bytes: ${kind}`] = of(kind);
  }
  await context.close();
  return numbers;
}

/** As in a train or a hotel. */
const SLOW = { delay: 40, speed: 10 };

async function laterVisit({ front, openProfile, device }, documents) {
  const context = await openProfile(windowOn(device));
  const { page: before } = await openIn(context, { front }, documents);
  await prepareVisits(context);
  // The browser keeps the compiled program only after the second visit.
  await visit(before, front);
  await sleep(1000);
  await visit(before, front);
  await sleep(1000);
  // In the same tab it might draw the old page once more, which would count for the new one.
  await before.close();
  const page = await openTab(context, device);
  await sleep(500);
  front.sent.length = 0;
  front.line = device && new Line(device.line);
  const { trace } = await record(context.browser(), async () => {
    await visit(page, front);
    await rest(page);
  });
  front.line = undefined;
  const numbers = await visited(page, trace);
  Object.assign(numbers, workAfter(trace, 'first letter'));
  numbers.requests = front.sent.length;
  await context.close();
  return numbers;
}

/** Waits until the checks are through: the number of words stands beside the grade. */
const isChecked = (page, mark) =>
  page.evaluate(
    (mark) =>
      window.__until(mark, () =>
        /\d/.test(document.querySelector('.word-count')?.textContent)
      ),
    mark
  );

async function typing({ browser, front, device }, words) {
  const { context, page } = await open(
    { browser, front, device },
    library(story('A long story', words))
  );
  await page.goto(front.url);
  await page.evaluate(
    (EDITOR) => window.__until('editor', () => document.querySelector(EDITOR)),
    EDITOR
  );
  await isChecked(page, 'checked');
  await sleep(2000);
  const spot = await page.evaluate(() => {
    const all = document.querySelectorAll('.ProseMirror > p');
    const one = all[all.length >> 1];
    one.scrollIntoView({ block: 'center' });
    const range = document.createRange();
    range.selectNodeContents(one);
    const { right, top, bottom } = [...range.getClientRects()].at(-1);
    window.__paragraph = () =>
      getSelection().focusNode.parentElement.closest('p').textContent;
    window.__keys = [];
    addEventListener(
      'keydown',
      ({ timeStamp }) => {
        const { length } = window.__paragraph();
        requestAnimationFrame(function look() {
          if (window.__paragraph().length === length)
            return requestAnimationFrame(look);
          window.__drawn(() =>
            window.__keys.push(performance.now() - timeStamp)
          );
        });
      },
      true
    );
    return [right - 1, (top + bottom) / 2];
  });
  await sleep(500);
  await (device ? page.touchscreen.tap(...spot) : page.mouse.click(...spot));
  await sleep(1000);
  const { trace } = await record(browser, async () => {
    await page.evaluate(() => performance.mark('typing begins'));
    for (const letter of TYPED) {
      await page.keyboard.press(letter === ' ' ? 'Space' : letter);
      await sleep(PAUSE);
    }
    await page.evaluate(() => performance.mark('typing ends'));
    // The checks run once somebody stops.
    await rest(page);
  });
  const { keys, text } = await page.evaluate(() => ({
    keys: window.__keys,
    text: window.__paragraph(),
  }));
  if (!text.replaceAll('\u00a0', ' ').includes(TYPED.trim()))
    throw new Error(`What was typed isn’t there: ${text.slice(-80)}`);
  await context.close();
  const sorted = keys.toSorted((a, b) => a - b);
  const during = trace.work('typing begins', 'typing ends');
  const after = trace.work('typing ends', 'rest ends');
  return {
    'from a key to the frame with the letter': sorted[sorted.length >> 1],
    'one key in twenty takes at least':
      sorted[Math.floor(sorted.length * 0.95)],
    'work for a key': during.main / TYPED.length,
    'longest block while typing': during.longest,
    'longest block after it': after.longest,
    'work of the checks in the background':
      (during.workers + after.workers) / TYPED.length,
  };
}

async function opening({ browser, front }, words) {
  const { context, page } = await open(
    { browser, front },
    library(...few().slice(0, 1), story('A long story', words))
  );
  await page.goto(front.url);
  await isChecked(page, 'ready');
  await sleep(1500);
  const row = page
    .getByRole('complementary')
    .getByRole('button', { name: /^A long story/ })
    .first();
  await row.hover();
  await sleep(500);
  const { trace } = await record(browser, async () => {
    await page.evaluate((words) => {
      const shown = () =>
        document.querySelector('.ProseMirror')?.firstElementChild
          ?.textContent === 'A long story';
      addEventListener('pointerdown', () => performance.mark('click'), {
        capture: true,
        once: true,
      });
      window.__shown = window.__until('shown', shown);
      const counted = () =>
        document.querySelector('.word-count')?.textContent.replaceAll(',', '');
      window.__checked = window.__until(
        'checked',
        () => shown() && Number.parseInt(counted()) > words * 0.9
      );
    }, words);
    await row.click();
    await page.evaluate(() => window.__checked);
    await rest(page);
  });
  await context.close();
  const { main, longest, workers } = trace.work('click', 'checked');
  return {
    'until it’s shown': trace.between('click', 'shown'),
    'until it’s checked': trace.between('click', 'checked'),
    'work until then': main,
    'longest block until then': longest,
    'work in the background until then': workers,
    ...workAfter(trace, 'checked'),
  };
}

async function memory({ browser, front }, documents) {
  const { context, page } = await open({ browser, front }, documents);
  await page.goto(front.url);
  await page.evaluate(
    (EDITOR) => window.__until('editor', () => document.querySelector(EDITOR)),
    EDITOR
  );
  await sleep(4000);
  const { trace } = await record(browser, async (devtools) => {
    await page.evaluate(() => performance.mark('measured'));
    await devtools.send('Tracing.requestMemoryDump', {
      deterministic: true,
      levelOfDetail: 'light',
    });
  });
  await context.close();
  return trace.memory(trace.mark('measured').pid);
}

const typingIn = (words) => ({
  name: `typing in ${words.toLocaleString('en-US')} words`,
  measure: (side) => typing(side, words),
});
const openingOf = (words) => ({
  name: `opening ${words.toLocaleString('en-US')} words`,
  measure: (side) => opening(side, words),
});
const long = () => library(story('A long story', LONG));
export const PARTS = [
  { name: 'first visit', measure: (side) => firstVisit(side) },
  {
    name: 'first visit on a slow line',
    measure: (side) => firstVisit(side, SLOW),
  },
  { name: 'later visit', measure: (side) => laterVisit(side, few()) },
  {
    name: 'later visit with 100,000 words',
    measure: (side) => laterVisit(side, long()),
  },
  ...[500, 10_000, 50_000, LONG].map(typingIn),
  ...[10_000, 50_000, LONG].map(openingOf),
  {
    name: 'memory',
    measure: async (side) => ({
      'memory with a short document': await memory(side, few()),
      'memory with 100,000 words': await memory(side, long()),
    }),
  },
];

/**
 * What a phone is for Google's Lighthouse, whose numbers many people know: its processor takes four times as long as the one
 * of a computer, and its line is one of a busy mobile network.
 */
export const MOBILE = { slower: 4, line: { delay: 150, speed: 1.6 } };
/** What is measured on a phone or a tablet. All visits there come through its slow line. */
export const PARTS_ON_A_DEVICE = [
  { name: 'first visit', measure: (side) => firstVisit(side) },
  { name: 'later visit', measure: (side) => laterVisit(side, few()) },
  ...[1000, 10_000].map(typingIn),
];
