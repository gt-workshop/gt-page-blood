// A person who does the same in our view and in the original's, with real keys and a real mouse.
import { setTimeout as pause } from 'node:timers/promises';

/** The part of two texts in which they differ, with a bit around it. */
function onlyOther(a, b) {
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  let end = 0;
  while (
    end < Math.min(a.length, b.length) - start &&
    a.at(-1 - end) === b.at(-1 - end)
  )
    end++;
  return [a, b].map(
    (text) =>
      `..${text.slice(Math.max(0, start - 80), text.length - end + 40)}..`
  );
}

/** The original broke, so there is nothing more to compare with. */
export class Broken extends Error {}

/** So low is a window in which most of a long document is far away. */
const LOW = 200;
/** Both views, each in a page of its own. */
export class Both {
  constructor(pages, name) {
    this.pages = pages;
    // Firefox either scrolls to the cursor before the view hears of it, or after that. Then the view has scrolled by itself,
    // and 5 pixels further.
    this.slack = name === 'firefox' ? 5 : 1;
    this.size = pages[0].viewportSize();
    this.story = [];
    /** What is left of something to compare without what doesn't count in it. */
    this.plain = (text) => text;
    this.errors = [[], []];
    pages.forEach((page, i) =>
      page.on('pageerror', (error) => this.errors[i].push(error))
    );
  }
  static async open(browser, open, script) {
    const pages = await Promise.all([0, 1].map(() => open(browser, script)));
    return new Both(pages, browser.name);
  }
  /** Shows a document in both, in the place of the one before. The window is low for a long one. */
  async show(options) {
    this.story = [];
    this.isLong = Boolean(options.long);
    const size = { ...this.size, ...(this.isLong && { height: LOW }) };
    await Promise.all(this.pages.map((page) => page.setViewportSize(size)));
    const shown = await Promise.all(
      this.pages.map((page, i) =>
        page.evaluate(
          ([kind, options]) => window.tests.start(kind, options),
          [i ? 'theirs' : 'ours', options]
        )
      )
    );
    this.story.push(shown[1]);
    await this.compare('it was shown');
  }
  /** Does something in both, and compares what came out of it after a while. */
  async do(name, act, ms = 30) {
    this.story.push(`${name}, and ${ms} ms`);
    const answers = await this.inBoth(name, act);
    await this.compare(name, answers, ms);
  }
  /** The answers of both pages. An error of ours counts more than one of the original. */
  async inBoth(after, act) {
    const answers = await Promise.allSettled(this.pages.map(act));
    answers.forEach(({ reason }, i) => reason && this.errors[i].push(reason));
    const tell = ([error]) =>
      `After ${after}, an error: ${error.stack}\n  ${this.story.slice(-15).join('\n  ')}`;
    if (this.errors[0].length) throw new Error(tell(this.errors[0]));
    if (this.errors[1].length) throw new Broken(tell(this.errors[1]));
    return answers.map(({ value }) => value);
  }
  async compare(after, answers = [], ms = 30) {
    const seen = await this.inBoth(after, (page) =>
      page.evaluate((ms) => window.tests.look(ms), ms)
    );
    const places = await this.settle(after);
    const [ours, theirs] = seen.map((one, i) => {
      const all = {
        ...one,
        'how far it is scrolled': String(places[i].scrolled),
        answer: JSON.stringify(answers[i] ?? null),
      };
      return Object.fromEntries(
        Object.entries(all).map(([what, text]) => [what, this.plain(text)])
      );
    });
    if (this.isLong)
      await this.inBoth(after, (page) =>
        page.evaluate(() => window.tests.choose())
      );
    this.box = places[1].box;
    for (const what in theirs)
      if (ours[what] !== theirs[what])
        throw new Error(this.tell(after, what, ours, theirs));
    this.last = theirs;
  }
  /**
   * Where both documents are, once they are equally high and have come to rest in the same place. Ours finds out a moment
   * later how high the blocks are that are far away, and browsers don't keep what somebody sees in its place at once. Some
   * of them also go to another place in many small steps.
   */
  async settle(after) {
    let before = [];
    for (let i = 0; ; i++) {
      const places = await this.inBoth(after, (page) =>
        page.evaluate(() => window.tests.place())
      );
      const now = places.map(({ scrolled }) => scrolled);
      const [ours, theirs] = now;
      const furthest = places.map(({ box }) => box.furthest);
      const isKnown = Math.abs(furthest[0] - furthest[1]) <= 1;
      const isStill =
        !this.isLong || (isKnown && String(now) === String(before));
      before = now;
      if ((ours === theirs && isStill) || i > 40) return places;
      // Browsers scroll by whole pixels, and ours may go there in several steps. And what a browser keeps in its place is up to
      // it once it has written over several blocks.
      const isClose =
        Math.abs(ours - theirs) <= this.slack || places[1].hasMerged;
      if (isClose && isStill)
        await this.pages[0].evaluate((top) => window.tests.scroll(top), theirs);
      else await pause(50);
    }
  }
  /** Says what is different, and what came before it. */
  tell(after, what, ours, theirs) {
    const [a, b] = onlyOther(ours[what], theirs[what]);
    const others = Object.keys(theirs).filter(
      (name) => name !== what && ours[name] !== theirs[name]
    );
    return [
      `After ${after}, the ${what} differs${others.length ? ` (and ${others.join(', ')})` : ''}:`,
      ...[`  ours     ${a}`, `  original ${b}`, '  Before that'],
      ...Object.entries(this.last ?? {}).map(
        ([name, value]) => `    ${name}: ${value}`
      ),
      ...[
        '  What was done',
        ...this.story.slice(-15).map((deed) => `    ${deed}`),
      ],
    ].join('\n');
  }
  /** Waits for some work with both pages, but no longer than this. A page in which a script never ends says nothing any more. */
  async inTime(work, ms) {
    const { promise, reject } = Promise.withResolvers();
    const timer = setTimeout(() => this.tellLate(ms).then(reject, reject), ms);
    await Promise.race([work, promise]).finally(() => clearTimeout(timer));
  }
  /** Says which page hangs, and after what. If both do, the browser does: for WebKit, one of its own commands can be endless. */
  async tellLate(ms) {
    const [ours, theirs] = await Promise.all(
      this.pages.map((page) =>
        Promise.race([page.evaluate(() => 'answers'), soon(5000, 'hangs')])
      )
    );
    const Kind = theirs === 'hangs' ? Broken : Error;
    return new Kind(
      `After ${ms} ms our page ${ours}, and the original's ${theirs}:\n  ${this.story.slice(-15).join('\n  ')}`
    );
  }
  /** Closes both. One that hangs is left behind. */
  close() {
    const closed = Promise.all(this.pages.map((page) => page.close()));
    return Promise.race([closed, soon(5000)]);
  }
}
const soon = (ms, value) =>
  new Promise((done) => setTimeout(done, ms, value).unref());

const TYPED = ['a', 'b', 'x', ' ', '.', '1'];
const KEYS = [
  ...[
    'Enter',
    'Enter',
    'Shift+Enter',
    'Backspace',
    'Backspace',
    'Delete',
    'Tab',
    'Shift+Tab',
  ],
  ...['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'],
  ...[
    'Shift+ArrowLeft',
    'Shift+ArrowRight',
    'Shift+ArrowUp',
    'Shift+ArrowDown',
  ],
  ...[
    'Alt+ArrowLeft',
    'Alt+ArrowRight',
    'Alt+ArrowUp',
    'Alt+ArrowDown',
    'Alt+Shift+ArrowLeft',
    'Alt+Shift+ArrowRight',
  ],
  ...[
    'Meta+ArrowLeft',
    'Meta+ArrowRight',
    'Meta+ArrowUp',
    'Meta+ArrowDown',
    'Meta+Shift+ArrowRight',
  ],
  ...[
    'Alt+Backspace',
    'Meta+Backspace',
    'Alt+Delete',
    'Shift+Backspace',
    'Control+h',
    'Control+d',
    'Control+k',
  ],
  ...[
    'Meta+z',
    'Meta+z',
    'Meta+Shift+z',
    'Meta+b',
    'Meta+i',
    'Meta+a',
    'Escape',
  ],
];

/** Uses a document for some steps, and does something of these kinds in each. */
export async function use(both, c, kinds, steps) {
  let last = '';
  for (let i = 0; i < steps; i++) {
    // Whoever uses an input method goes on with it for a while.
    last = last === 'compose' && c.is(0.6) ? last : c.pick(kinds);
    await both.do(...randomDeed(c, both.box, last), randomPause(c));
  }
}
/** Something that a person could do next: what it is called, and what does it. The document is in this box. */
function randomDeed(c, box, kind) {
  if (kind === 'type') {
    const text = Array.from({ length: 1 + c.below(4) }, () =>
      c.pick(TYPED)
    ).join('');
    return [`typing "${text}"`, (page) => page.keyboard.type(text)];
  }
  if (kind === 'key') {
    const key = c.pick(KEYS);
    return [key, (page) => page.keyboard.press(key)];
  }
  if (kind === 'insert') {
    const text = c.pick(['😀', 'two words', 'é']);
    return [`inserting ${text}`, (page) => page.keyboard.insertText(text)];
  }
  if (kind === 'copy') return randomCopy(c);
  if (kind === 'paste') return randomPaste(c);
  if (kind === 'early') return earlyPaste(c);
  if (kind in EARLY_DROPS) return earlyDrop(c, kind);
  if (kind === 'compose') return randomWriting(c);
  if (kind === 'scroll') return scrollTo(Math.round(c.next() * box.furthest));
  if (kind === 'correct') return seeded(c, 'correcting a word', 'correct');
  if (kind === 'format')
    return seeded(c, 'other looks by the browser', 'format');
  if (kind === 'mark') return seeded(c, 'other marks', 'mark');
  if (kind === 'allow')
    return seeded(c, 'allowing to edit', 'allow', c.is(0.7));
  const points = [0, 1].map(() => [
    box.left + c.next() * box.width,
    box.top + c.next() * box.height,
  ]);
  if (kind === 'drop') return randomDrop(c, points[0]);
  if (kind === 'tap')
    return [
      `a tap at ${rounded(points[0])}`,
      (page) => page.touchscreen.tap(...points[0]),
    ];
  if (kind === 'move' && box.grips.length)
    return dragOver(c.pick(box.grips), points[1], c.is(0.3) ? ['Alt'] : []);
  return kind === 'click' ? randomClick(c, points[0]) : dragOver(...points);
}
/** How long the person waits after that, in milliseconds. */
const randomPause = (c) => c.pick([0, 5, 25, 30, 60, 250, 700]);

/** Scrolls the window of a long document. */
export const scrollTo = (top) => [
  `scrolling to ${top}`,
  (page) => page.evaluate((top) => window.tests.scroll(top), top),
];
const rounded = (point) => point.map((n) => n.toFixed(1)).join(', ');
/** Does something while keys are held. */
export async function holding(page, keys, act) {
  for (const key of keys) await page.keyboard.down(key);
  const answer = await act();
  for (const key of keys) await page.keyboard.up(key);
  return answer;
}
function randomClick(c, point) {
  const clickCount = c.pick([1, 1, 1, 2, 3]);
  const held = c.pick([[], [], [], ['Shift'], ['Meta']]);
  return [
    `${clickCount} clicks at ${rounded(point)} with ${held}`,
    (page) => holding(page, held, () => click(page, point, clickCount)),
  ];
}
/** How long the button is down in a click, and how long it is up before the next one, in milliseconds of the page. */
const CLICK = 60;
/** Clicks like a person: the page hears of a new selection while the button is still down. */
async function click(page, point, count = 1) {
  await page.mouse.move(...point);
  for (let clickCount = 1; clickCount <= count; clickCount++) {
    if (clickCount > 1) await pass(page, CLICK);
    await page.mouse.down({ clickCount });
    await pass(page, CLICK);
    await page.mouse.up({ clickCount });
  }
}
const pass = (page, ms) => page.evaluate((ms) => window.tests.pass(ms), ms);
/**
 * How long the button is down before the mouse moves, in milliseconds. Both pages have to hear of the press first: once the
 * view has corrected the cursor, Chrome moves it along instead of selecting. And on a Mac, Chrome drags selected text only
 * after 150 ms, which it does at once elsewhere.
 */
const HELD = 200;
/** Goes from one point to another with the button down. That drags what was there, or selects what is between them. */
const dragOver = (from, to, held = []) => [
  `dragging from ${rounded(from)} to ${rounded(to)} with ${held}`,
  async (page) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    // Only the browser needs this time. That of the page stands still.
    await page.waitForTimeout(HELD);
    await holding(page, held, async () => {
      await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2);
      await page.mouse.move(...to);
      await page.mouse.up();
    });
  },
];
/** Something that the page does by itself, with a seed of its own unless something else is given. */
function seeded(c, name, what, given = c.below(2 ** 31)) {
  return [
    `${name}: ${given}`,
    (page) =>
      page.evaluate(
        ([what, given]) => window.tests[what](given),
        [what, given]
      ),
  ];
}
function randomDrop(c, point) {
  const seed = c.below(2 ** 31);
  return [
    `dropping ${seed} at ${rounded(point)}`,
    taking('', 'dropRandom', seed, point),
  ];
}
/** Does something for which the program may take over, as `taken` says. */
const taking =
  (taken, name, ...args) =>
  (page) =>
    page.evaluate(
      ([taken, name, args]) => {
        window.tests.take(taken);
        const answer = window.tests[name](...args);
        window.tests.take('');
        return answer;
      },
      [taken, name, args]
    );
function randomCopy(c) {
  const type = c.pick(['copy', 'copy', 'cut']);
  const taken = c.pick(['', '', '', 'copied', type]);
  return [
    `${type}, where the program takes "${taken}"`,
    taking(taken, 'copySelected', type),
  ];
}
function randomPaste(c) {
  const seed = c.below(2 ** 31);
  const taken = c.pick(['', '', '', 'paste']);
  const held = c.is(0.2) ? ['Shift'] : [];
  return [
    `pasting ${seed} with ${held}, where the program takes "${taken}"`,
    (page) =>
      holding(page, held, () => taking(taken, 'pasteRandom', seed)(page)),
  ];
}
/**
 * Pastes a text and goes on typing, and ours gets the text in only after that. Nothing is selected, because what somebody
 * types looks like what it replaces.
 */
function earlyPaste(c) {
  const seed = c.below(2 ** 31);
  const text = c.pick(['a', 'so', 'two words', '.']);
  return [
    `pasting ${seed} and typing "${text}" before it is there`,
    async (page) => {
      await page.keyboard.press('ArrowRight');
      await page.evaluate((seed) => window.tests.pasteEarly(seed), seed);
      await page.keyboard.type(text);
      await page.evaluate(() => window.tests.catchUp());
    },
  ];
}

/** What somebody does in the first line around a drop that ours can't read yet, and what there is to see in between. */
const EARLY_DROPS = {
  async 'drop, type'({ drop, click, catchUp }, page, text) {
    await drop();
    await click();
    await page.keyboard.type(text);
    await catchUp();
  },
  async 'drop, leave'({ drop, click, catchUp, look }, page) {
    await drop();
    await page.evaluate(() => window.tests.leave());
    await catchUp();
    const { document, focus } = await look();
    await click();
    return { document, focus };
  },
  async 'drop, write'({ drop, click, catchUp, look }, page, text) {
    await drop();
    await click();
    await writeOn(page, text);
    await catchUp();
    await writeOn(page, text + text);
    await writeForGood(page, text);
    await look();
  },
  async 'write, drop'({ drop, catchUp, look }, page, text) {
    await writeOn(page, text);
    await drop();
    await catchUp();
    const { document, selection, focus } = await look();
    await writeForGood(page, text);
    return { document, selection, focus };
  },
};
/** The cursor has to stay where somebody has gone on, and nothing of what they write may get lost. */
function earlyDrop(c, kind) {
  const seed = c.below(2 ** 31);
  const text = c.pick(kind.includes('write') ? WRITTEN : ['a', 'so', '.']);
  return [
    `${kind}: ${seed} and "${text}"`,
    async (page) => {
      const ask = (name, given) =>
        page.evaluate(
          ([name, given]) => window.tests[name](given),
          [name, given]
        );
      const line = await ask('firstLine');
      const person = {
        async click() {
          await click(page, line);
          // So soon after the last one, WebKit doesn't always send the event `click`.
          await ask('forget');
        },
        drop: () => ask('dropEarly', seed),
        catchUp: () => ask('catchUp'),
        look: () => ask('look', 100),
      };
      await person.click();
      return EARLY_DROPS[kind](person, page, text);
    },
  ];
}

const WRITTEN = [
  'm',
  'み',
  'みず',
  '水',
  'にほんご',
  '日本語',
  'ㅎ',
  '한',
  'e',
  'é',
  'ni hao',
  '你好',
];
const sessions = new WeakMap();
/** Chrome's own protocol, which can do what an input method does. */
async function protocol(page) {
  if (!sessions.has(page))
    sessions.set(page, await page.context().newCDPSession(page));
  return sessions.get(page);
}
/** Shows a text that an input method is still working on, with the cursor in it. */
export const writeOn = async (page, text, caret = text.length) =>
  (await protocol(page)).send('Input.imeSetComposition', {
    text,
    selectionStart: caret,
    selectionEnd: caret,
  });
export const writeForGood = async (page, text) =>
  (await protocol(page)).send('Input.insertText', { text });
/** Writes an "e" and holds its key while something is done. On a Mac, that writes nothing more, and offers other letters. */
export async function holdLetter(page, act) {
  const key = { key: 'e', code: 'KeyE', windowsVirtualKeyCode: 69 };
  const session = await protocol(page);
  const press = (type, more) =>
    session.send('Input.dispatchKeyEvent', { type, ...key, ...more });
  await press('keyDown', { text: 'e' });
  for (let i = 0; i < 3; i++) await press('rawKeyDown', { autoRepeat: true });
  await act();
  await press('keyUp');
}
/** Writes on with an input method, takes over what was written, or gives up. */
function randomWriting(c) {
  const text = c.pick(WRITTEN);
  const kind = c.pick(['on', 'on', 'on', 'done', 'done', 'nothing']);
  const caret = c.is(0.8) ? text.length : c.below(text.length + 1);
  const hasKey = c.is(0.6);
  return [
    {
      on: `writing ${text} with the cursor at ${caret}`,
      done: `writing ${text} for good`,
      nothing: 'writing nothing',
    }[kind],
    async (page) => {
      const session = await protocol(page);
      const key = { key: 'Process', code: 'KeyA', windowsVirtualKeyCode: 229 };
      if (hasKey)
        await session.send('Input.dispatchKeyEvent', {
          type: 'rawKeyDown',
          ...key,
        });
      if (kind === 'done') await writeForGood(page, text);
      else if (kind === 'on') await writeOn(page, text, caret);
      else await writeOn(page, '');
      if (hasKey)
        await session.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
    },
  ];
}
