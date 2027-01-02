/**
 * Whoever is here for the first time can write before GT Page is there. Then
 * it takes over what they have written, and nobody notices. Everybody else
 * only sees the frame until then.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { seedsOr } from '../../../tools/bloodjs/test/seeds.mts';
import { everywhere } from './everywhere.ts';
import { answered, DOCUMENT, visit } from './visit.ts';

const { origin } = await visit('page');
const FIELD = '.opening .ProseMirror';
const PROGRAM = '**/assets/editor-*.js';
const WINDOW = { viewport: { width: 1280, height: 800 } };

/** Opens GT Page, whose program only comes once `arrive` is called. */
async function open(
  context: BrowserContext,
  address = '/',
  prepare?: (page: Page) => Promise<unknown>
) {
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  const called = Promise.withResolvers<void>();
  await page.route(PROGRAM, async (route) => {
    await called.promise;
    // By then the page may be gone.
    await route.continue().catch(() => {});
  });
  // Nothing here asks somebody else.
  const isOutside = (url: URL) => url.origin !== origin;
  await page.route(isOutside, (route) => route.abort());
  await prepare?.(page);
  await page.goto(origin + address, { waitUntil: 'commit' });
  return {
    page,
    arrive: () => called.resolve(),
    /** Waits until somebody can write in the HTML. */
    invited: () =>
      page.waitForFunction(
        (field) => document.activeElement?.matches(field),
        FIELD
      ),
    /** Waits until they can do so in GT Page. */
    ready: () => page.waitForSelector(`${DOCUMENT}-focused`),
  };
}

/** Whether a browser has drawn anything yet. WebKit needs `opening.css` for that while the program is on its way. */
const isDrawn = (page: Page) =>
  page
    .waitForFunction(
      () => performance.getEntriesByName('first-contentful-paint').length,
      undefined,
      { polling: 50, timeout: 10_000 }
    )
    .then(Boolean, () => false);

/** The document in the library. */
const row = (name: string) => `.library [data-file][aria-label^="${name}"]`;

const inWindows = (
  act: (browser: Browser, engine: string) => Promise<unknown>
) =>
  everywhere(async (_, engine, browser) => void (await act(browser, engine)));

/** What is in the document and selected there. This runs in a browser. */
function look() {
  const field = document.querySelector('.ProseMirror')!;
  const lines = (around: Node) =>
    Array.from(around.childNodes, (line) => line.textContent).join('\n');
  const { anchorNode, anchorOffset, focusNode, focusOffset } = getSelection()!;
  const place = (node: Node | null, offset: number) => {
    if (!field.contains(node)) return 'somewhere else';
    const before = new Range();
    before.setStart(field, 0);
    before.setEnd(node!, offset);
    return lines(before.cloneContents()).length;
  };
  return {
    text: lines(field),
    blocks: Array.from(field.children, ({ localName }) => localName).join(),
    from: place(anchorNode, anchorOffset),
    to: place(focusNode, focusOffset),
    hasFocus: document.activeElement === field,
    fields: document.querySelectorAll('[contenteditable=true]').length,
  };
}

// What somebody writes.

const MOVES = ['ArrowLeft', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
/** What belongs together. */
const CORRECTIONS = [
  ['Backspace'],
  ['Delete'],
  ['Shift+ArrowLeft'],
  ['Shift+ArrowLeft', 'Shift+ArrowLeft', 'x'],
  ['Shift+ArrowUp', 'Backspace'],
  ['ControlOrMeta+a', 'Backspace'],
  ['ControlOrMeta+a', 'x'],
];
/** Most people only write. Some go back and correct something. */
function story(seed: number) {
  let state = seed % 2_147_483_647 || 1;
  const below = (limit: number) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % limit;
  };
  const corrects = below(2) === 1;
  const key = () => {
    const kind = below(100);
    if (corrects && kind < 8) return CORRECTIONS[below(CORRECTIONS.length)]!;
    if (corrects && kind < 16) return [MOVES[below(MOVES.length)]!];
    if (kind < 24) return ['Enter'];
    return [kind < 36 ? 'Space' : 'abcdefgh.,1-#*'[below(14)]!];
  };
  const keys = Array.from({ length: 8 + below(25) }, key).flat();
  return {
    keys: keys.map((name) => ({ name, pause: below(50) })),
    /** After how many keys GT Page comes. */
    arrival: below(keys.length),
  };
}

async function write(
  context: BrowserContext,
  { keys, arrival }: ReturnType<typeof story>,
  isEarly: boolean
) {
  const { page, arrive, invited, ready } = await open(context);
  const errors: unknown[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await invited();
  if (!isEarly) {
    arrive();
    await ready();
  }
  // Nobody may see a frame without the text or without its cursor.
  await page.evaluate(() => {
    const odd = new Set<string>();
    Object.assign(window, { odd });
    const look = () => {
      const fields = document.querySelectorAll('.ProseMirror');
      if (fields.length !== 1) odd.add(`${fields.length} documents`);
      if (document.activeElement !== fields[0]) odd.add('no focus');
      requestAnimationFrame(look);
    };
    look();
  });
  for (const [i, { name, pause }] of keys.entries()) {
    if (i === arrival) arrive();
    await page.keyboard.press(name);
    // A browser says a moment later that the cursor has moved. GT Page, as the original, doesn't know of it before that.
    await page.waitForTimeout(/Arrow|\+a/.test(name) ? 50 : pause);
  }
  await ready();
  await page.waitForTimeout(100);
  const odd = await page.evaluate(() => [
    ...(window as unknown as { odd: Set<string> }).odd,
  ]);
  const seen = await page.evaluate(look);
  await page.close();
  return { ...seen, odd, errors };
}

test('what somebody writes before GT Page is there ends as if it had been', () =>
  inWindows(async (browser, engine) => {
    for (const seed of seedsOr(1, 5)) {
      const one = story(seed);
      const [early, later] = await Promise.all(
        [true, false].map(async (isEarly) => {
          const context = await browser.newContext(WINDOW);
          const seen = await write(context, one, isEarly);
          await context.close();
          return seen;
        })
      );
      const keys = one.keys.map(({ name }) => name).join(' ');
      assert.deepEqual(
        early,
        later,
        `SEED=${seed} in ${engine}. GT Page came after ${one.arrival} keys: ${keys}`
      );
      assert.deepEqual([early!.odd, early!.errors], [[], []], `SEED=${seed}`);
    }
  }));

test('a space stays one where somebody splits a line, and so does a no-break space', () =>
  inWindows(async (browser, engine) => {
    for (const space of [' ', '\u00a0'])
      for (const isEarly of [true, false]) {
        const context = await browser.newContext(WINDOW);
        const { page, arrive, invited, ready } = await open(context);
        await invited();
        const come = async () => {
          arrive();
          await ready();
          await page.waitForTimeout(100);
        };
        if (!isEarly) await come();
        const write = async (words: string, ...keys: string[]) => {
          await page.keyboard.type(words);
          for (const key of keys) {
            await page.keyboard.press(key);
            await page.waitForTimeout(50);
          }
        };
        await write(`a${space}b`, 'ArrowLeft', 'Enter', 'ArrowRight', 'Enter');
        // These two lines are joined again.
        await write(`c${space}d`, 'ArrowLeft', 'Enter', 'Backspace');
        if (isEarly) await come();
        const { text } = await page.evaluate(look);
        const about = `${isEarly ? 'before' : 'in'} GT Page in ${engine}`;
        assert.equal(text, `a${space}\nb\nc${space}d`, about);
        await context.close();
      }
  }));

/** Where everything on the paper is, and each of its styles. This runs in a browser. */
function measure() {
  const all = document.querySelectorAll(
    '.scroll-page, .page-content, .paper, .writing-surface, .ProseMirror, .ProseMirror p'
  );
  return Array.from(all, (one) => {
    const about = one.classList.item(0) ?? one.localName;
    const { x, y, width, height } = one.getBoundingClientRect();
    const write = (part = '') => {
      const style = getComputedStyle(one, part);
      return Array.from(style)
        .filter((name) => !name.startsWith('--'))
        .map((name) => `${name}${part}: ${style.getPropertyValue(name)}`);
    };
    const place = `place: ${[x, y, width, height].join(' ')}`;
    return [place, ...write(), ...write('::before')].map(
      (line) => `${about} ${line}`
    );
  }).flat();
}
/** What has changed since then. */
const changes = (now: string[], before: string[]) =>
  now.length === before.length
    ? now.flatMap((line, i) =>
        line === before[i] ? [] : [`${before[i]}, and then ${line}`]
      )
    : [`${before.length} lines, and then ${now.length}`];

/** What somebody may have chosen before, although there are no documents: some browsers only throw these away. */
const CHOICES = [
  {},
  { theme: 'dark', writing: 'false', 'library-width': '300' },
];

test('nothing moves when GT Page comes', () =>
  inWindows((browser, engine) =>
    Promise.all(
      [380, 1280, 1920].flatMap((width) =>
        CHOICES.map(async (chosen) => {
          const about = `${engine}, ${width} wide, ${JSON.stringify(chosen)}`;
          const context = await browser.newContext({
            viewport: { width, height: 800 },
          });
          await context.addInitScript((chosen) => {
            for (const [name, value] of Object.entries(chosen))
              localStorage.setItem(`gt-page-${name}`, value);
          }, chosen);
          const { page, arrive, invited, ready } = await open(context);
          await invited();
          // The words that invite somebody have to have their font. A page that still waits for its program never says so.
          await page.waitForFunction(() => {
            const all = Array.from(document.fonts, ({ status }) => status);
            return all.includes('loaded') && !all.includes('loading');
          });
          const blank = await page.evaluate(measure);
          assert.ok(blank.includes('p content::before: "Start writing…"'));
          await page.keyboard.type('We walk to the lake.');
          for (const line of ['', 'The sun is low, and the water is cold.']) {
            await page.keyboard.press('Enter');
            await page.keyboard.type(line);
          }
          await page.evaluate(() => {
            const places = new Set<string>();
            const look = () => {
              const last = document.querySelector('.ProseMirror p:last-child');
              const { x, y, width } = last!.getBoundingClientRect();
              places.add([x, y, width].join(' '));
              requestAnimationFrame(look);
            };
            look();
            // Only Chrome knows of these. The bar gets the name of the document now.
            const shifts: string[] = [];
            type Shift = PerformanceEntry & { sources: { node: Element }[] };
            new PerformanceObserver((list) => {
              for (const { sources } of list.getEntries() as Shift[])
                for (const { node } of sources)
                  if (!node?.closest?.('.topbar')) shifts.push(String(node));
            }).observe({ type: 'layout-shift' });
            Object.assign(window, { places, shifts });
          });
          const before = await page.evaluate(measure);
          arrive();
          await ready();
          await page.waitForTimeout(200);
          const now = await page.evaluate(measure);
          assert.deepEqual(changes(now, before), [], about);
          const { places, shifts } = await page.evaluate(() => {
            const { places, shifts } = window as unknown as {
              places: Set<string>;
              shifts: string[];
            };
            return { places: [...places], shifts };
          });
          assert.equal(places.length, 1, `${about}: ${places.join(', then ')}`);
          assert.deepEqual(shifts, [], about);
          // Somebody deletes all of it again.
          await page.keyboard.press('ControlOrMeta+a');
          await page.keyboard.press('Backspace');
          await page.waitForFunction(
            () => !document.querySelector('.ProseMirror')!.textContent
          );
          const again = await page.evaluate(measure);
          assert.deepEqual(changes(again, blank), [], about);
          await context.close();
        })
      )
    )
  ));

// What belongs to it.

test('the words are saved, and one step takes them back', () =>
  inWindows(async (browser, engine) => {
    const context = await browser.newContext(WINDOW);
    const { page, arrive, invited, ready } = await open(context);
    await invited();
    await page.keyboard.type('# One');
    await page.keyboard.press('Enter');
    await page.keyboard.type('two');
    arrive();
    await ready();
    const words = async (text: string) => {
      const isThere = (text: string) =>
        Array.from(
          document.querySelectorAll('.ProseMirror > *'),
          (line) => `${line.localName} ${line.textContent}`
        ).join('|') === text;
      await page.waitForFunction(isThere, text).catch(async () => {
        const seen = await page.evaluate(look);
        assert.fail(`${engine}: ${JSON.stringify(seen)}, and not ${text}`);
      });
    };
    await words('p # One|p two');
    await page.keyboard.press('ControlOrMeta+z');
    await words('p ');
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await words('p # One|p two');
    // The title in the library follows the text, and the text is there again the next time.
    await page.waitForSelector(row('# One'));
    await page.waitForFunction(() =>
      dispatchEvent(new Event('beforeunload', { cancelable: true }))
    );
    await page.reload();
    await page.waitForSelector(DOCUMENT);
    await words('p # One|p two');
    await context.close();
  }));

test('nothing else can be used before GT Page is there, and whatever isn’t typing does nothing', () =>
  inWindows(async (browser, engine) => {
    const context = await browser.newContext(WINDOW);
    const { page, invited } = await open(context);
    await invited();
    await page.keyboard.type('one');
    for (const key of ['ControlOrMeta+a', 'ControlOrMeta+b', 'ControlOrMeta+i'])
      await page.keyboard.press(key);
    await page.evaluate(() => {
      const field = document.querySelector('.ProseMirror')!;
      const inputs = ['insertLineBreak', 'insertFromPaste', 'insertFromDrop'];
      const events = [
        ...inputs.map(
          (inputType) =>
            new InputEvent('beforeinput', { inputType, cancelable: true })
        ),
        new DragEvent('dragover', { cancelable: true }),
        new DragEvent('drop', { cancelable: true }),
      ];
      // Without an answer, the browser would do what it always does.
      for (const event of events)
        if (field.dispatchEvent(event)) throw new Error(event.type);
    });
    assert.equal(
      await page.innerHTML('.ProseMirror'),
      '<p>one</p>',
      `bold and italic in ${engine}`
    );
    const usable = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll(
          'a, button, input, select, textarea, summary, [tabindex], [contenteditable]'
        )
      )
        .filter((one) => !one.closest('[inert]'))
        .map((one) => one.outerHTML)
    );
    assert.equal(usable.length, 1, usable.join('\n'));
    assert.match(usable[0]!, /role="textbox"/);
    await context.close();
  }));

// The ways to write with an input method.

test('GT Page waits for the end of a word with an input method', () =>
  inWindows(async (browser, engine) => {
    for (const isAndroid of [false, true]) {
      const context = await browser.newContext({
        ...WINDOW,
        ...(isAndroid ? { userAgent: 'Mozilla/5.0 (Linux; Android 16)' } : {}),
      });
      const { page, arrive, invited, ready } = await open(context);
      await invited();
      await page.keyboard.type('a');
      const tell = (type: string) =>
        page.evaluate((type) => {
          const event = new CompositionEvent(type, { bubbles: true });
          document.querySelector('.ProseMirror')!.dispatchEvent(event);
        }, type);
      await tell('compositionstart');
      await page.keyboard.type('b');
      const loaded = page.waitForResponse(PROGRAM);
      arrive();
      await loaded;
      await page.waitForTimeout(500);
      assert.ok(await page.$(FIELD), `GT Page came too early in ${engine}`);
      if (isAndroid)
        // Nobody says that they are done. It's some time later now.
        await page.evaluate(() => {
          const now = performance.now.bind(performance);
          performance.now = () => now() + 5000;
        });
      else {
        await page.keyboard.type('c');
        await tell('compositionend');
      }
      await ready();
      const { text } = await page.evaluate(look);
      assert.equal(text, isAndroid ? 'ab' : 'abc', engine);
      await context.close();
    }
  }));

test('GT Page waits for the end of a word in Japanese', () =>
  inWindows(async (browser, engine) => {
    if (engine !== 'chromium') return;
    const context = await browser.newContext(WINDOW);
    const { page, arrive, invited, ready } = await open(context);
    const keyboard = await context.newCDPSession(page);
    const compose = (text: string) =>
      keyboard.send('Input.imeSetComposition', {
        text,
        selectionStart: text.length,
        selectionEnd: text.length,
      });
    await invited();
    await page.keyboard.type('ab ');
    await compose('に');
    await compose('にほ');
    arrive();
    await page.waitForTimeout(500);
    await compose('にほん');
    assert.ok(await page.$(FIELD));
    await keyboard.send('Input.insertText', { text: '日本' });
    await page.keyboard.type('!');
    await ready();
    const { text, to } = await page.evaluate(look);
    assert.deepEqual([text, to], ['ab 日本!', 6]);
    await context.close();
  }));

// Who is new.

test('only somebody new sees a page to write on before GT Page is there', () =>
  inWindows(async (browser, engine) => {
    const isInvited = async (
      context: BrowserContext,
      about: string,
      address?: string,
      prepare?: (page: Page) => Promise<unknown>
    ) => {
      const { page, arrive } = await open(context, address, prepare);
      await page.waitForSelector('.opening');
      // Without a database that answers, this is all there is to wait for.
      await answered(page).catch(() => page.waitForTimeout(200));
      const isThere = Boolean(await page.$('.ProseMirror'));
      if (!isThere)
        assert.ok(await page.$('.opening[inert][aria-busy=true]'), about);
      assert.ok(await isDrawn(page), `Nothing of the page shows: ${about}`);
      arrive();
      await page.waitForFunction(() => !document.querySelector('.opening'));
      assert.ok((await page.locator('.ProseMirror').count()) < 2, about);
      await page.close();
      return isThere;
    };
    const visits: [
      about: string,
      expected: boolean,
      address?: string,
      prepare?: (page: Page) => Promise<unknown>,
    ][] = [
      ['somebody new', true],
      ['somebody new with a link that counts visitors', true, '/?ref=friends'],
      ['somebody new in safe mode', true, '/?safe=1'],
      ['a link to a document', false, '/example.com/notes.md'],
      [
        'a browser without storage',
        false,
        '/',
        (page) =>
          page.addInitScript(() => {
            IDBFactory.prototype.open = () => {
              throw new Error('This browser keeps nothing');
            };
          }),
      ],
      [
        'a browser that says too late who is new',
        false,
        '/',
        (page) =>
          page.addInitScript(() => {
            let held: Promise<unknown>;
            Object.defineProperty(window, 'firstVisit', {
              get: () => held,
              set: (told: Promise<unknown>) => {
                const there = '.workspace:not(.opening)';
                held = new Promise<void>((done) => {
                  const wait = setInterval(() => {
                    if (!document.querySelector(there)) return;
                    clearInterval(wait);
                    void told.then(() => done());
                  });
                });
              },
            });
          }),
      ],
    ];
    await Promise.all(
      visits.map(async ([about, expected, address, prepare]) => {
        const context = await browser.newContext(WINDOW);
        about = `${about} in ${engine}`;
        assert.equal(
          await isInvited(context, about, address, prepare),
          expected,
          about
        );
        if (expected)
          assert.equal(await isInvited(context, `${about}, again`), false);
        await context.close();
      })
    );
  }));

test('the browser asks before somebody loses words that nobody has saved', () =>
  inWindows(async (browser, engine) => {
    const context = await browser.newContext(WINDOW);
    const { page, arrive, invited, ready } = await open(context);
    await invited();
    const asked: string[] = [];
    page.on('dialog', (dialog) => {
      asked.push(dialog.type());
      return dialog.accept();
    });
    await page.keyboard.type('a');
    await page.reload({ waitUntil: 'commit' });
    assert.deepEqual(asked, ['beforeunload'], engine);
    // Now there is a database, so this is somebody who was here before.
    await page.waitForSelector('.opening');
    await answered(page);
    assert.equal(await page.$('.ProseMirror'), null, engine);
    arrive();
    await ready();
    await page.keyboard.type('b');
    await page.waitForSelector(`${DOCUMENT} p:text-is("b")`);
    await context.close();
  }));

test('the page stays blank for the words when another tab was faster', () =>
  inWindows(async (browser, engine) => {
    const context = await browser.newContext(WINDOW);
    const first = await open(context);
    await first.invited();
    const second = await open(context);
    second.arrive();
    await second.ready();
    await second.page.keyboard.type('In the other tab');
    await second.page.waitForSelector(row('In the other tab'));
    await second.page.close({ runBeforeUnload: true });
    await first.page.bringToFront();
    await first.page.keyboard.type('In this tab');
    first.arrive();
    await first.ready();
    const { text } = await first.page.evaluate(look);
    assert.equal(text, 'In this tab', engine);
    for (const name of ['In this tab', 'In the other tab'])
      await first.page.waitForSelector(row(name));
    await context.close();
  }));

// When it goes wrong.

/** What the page says then. Nobody can write any more. */
async function problem(page: Page) {
  const alert = page.getByRole('alert');
  await alert.waitFor();
  assert.equal(await page.locator('[contenteditable=true]').count(), 0);
  return alert.textContent();
}

test('GT Page says that it didn’t load, and keeps the words', () =>
  inWindows(async (browser, engine) => {
    const broken: Record<string, (page: Page) => Promise<unknown>> = {
      'the program is gone': (page) =>
        page.route(PROGRAM, (route) => route.abort()),
      'the browser is too old for it': (page) =>
        page.route(PROGRAM, (route) =>
          route.fulfill({ contentType: 'text/javascript', body: 'new new(' })
        ),
      'it takes too long': (page) =>
        page.addInitScript(() => {
          const { setTimeout } = window;
          const wait = (act: () => void, time?: number) => {
            if (time !== 20_000) return setTimeout(act, time);
            Object.assign(window, { giveUp: act });
          };
          Object.assign(window, { setTimeout: wait });
        }),
    };
    await Promise.all(
      Object.entries(broken).map(async ([about, prepare]) => {
        const isLate = about === 'it takes too long';
        about = `${about} in ${engine}`;
        const context = await browser.newContext(WINDOW);
        const { page, arrive } = await open(context, '/', prepare);
        await page.waitForSelector(FIELD);
        if (isLate) {
          await page.keyboard.type('one');
          await page.keyboard.press('Enter');
          await page.keyboard.type('two');
          await page.evaluate(() =>
            (window as unknown as { giveUp: () => void }).giveUp()
          );
        }
        const said = await problem(page);
        assert.match(said!, /^Part of GT Page didn’t load/, about);
        const { text } = await page.evaluate(look);
        assert.equal(text, isLate ? 'one\ntwo' : '', about);
        // Nothing invites them any more either.
        const hint = await page.evaluate(() => {
          const line = document.querySelector('.ProseMirror p')!;
          return getComputedStyle(line, '::before').content;
        });
        assert.doesNotMatch(hint, /Start writing/, about);
        if (isLate) {
          // And then it comes after all.
          arrive();
          await page.waitForSelector(`${DOCUMENT} p:text-is("two")`);
          assert.equal((await page.evaluate(look)).text, text, about);
          assert.equal(await page.getByRole('alert').count(), 0, about);
        }
        await context.close();
      })
    );
  }));

test('words can still be copied when the computer is full', () =>
  inWindows((browser, engine) =>
    Promise.all(
      ['one', ''].map(async (words) => {
        const context = await browser.newContext(WINDOW);
        await context.addInitScript(() => {
          IDBObjectStore.prototype.put = () => {
            throw new DOMException('Full', 'QuotaExceededError');
          };
        });
        const { page, arrive, invited } = await open(context);
        await invited();
        await page.keyboard.type(words);
        arrive();
        const said = await problem(page);
        assert.match(said!, /^Local storage is full/, engine);
        // Without any, only the problem shows, as for everybody else.
        const left = await page.locator('.ProseMirror').allTextContents();
        assert.deepEqual(left, words ? [words] : [], engine);
        await context.close();
      })
    )
  ));
