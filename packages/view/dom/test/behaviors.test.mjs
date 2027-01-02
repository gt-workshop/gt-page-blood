// Dialogs, menus and lists in a real browser, because only one knows about focus and places.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, test as once } from 'node:test';
import { CHROME, playwright } from '../../../../tools/bloodjs/test/chrome.mts';
import { build } from './build.mjs';

const dir = build('behaviors');
const PAGE = `<!doctype html><style>
  body { margin: 0; font: 16px/20px sans-serif }
  #area { height: 300px; overflow: auto; position: relative }
  .dropdown { position: relative; width: 100px }
  .menu { position: absolute; top: 100% }
  .menu[data-above] { top: auto; bottom: 100% }
  .menu[inert] { display: none }
  dialog { margin-top: var(--dialog-top, auto); max-height: 400px; padding: 0 }
  [popover] { inset: auto; margin: 0; padding: 0; border: 0 }
</style><div id=root></div><script type=module>
  import * as trial from '/view/dom/trial.js';
  const program = trial.start(document.getElementById('root'));
  window.show = (lines) => trial.send(program, { $: 'Show', _0: lines });
  window.focusOn = (name) => trial.send(program, { $: 'Ask', _0: { $: 'Focus', _0: name } });
  window.press = (name) => trial.send(program, { $: 'Ask', _0: { $: 'Press', _0: name } });
</script>`;
const server = createServer(async (request, response) => {
  if (request.url === '/')
    return response.setHeader('content-type', 'text/html').end(PAGE);
  const file = await readFile(join(dir, request.url)).catch(() => undefined);
  if (!file) return response.writeHead(404).end();
  response.setHeader('content-type', 'text/javascript').end(file);
});
await new Promise((done) => server.listen(0, 'localhost', done));
const browser = await playwright.chromium.launch({ executablePath: CHROME });
const safari = await playwright.webkit.launch();
after(async () => {
  await Promise.all([browser.close(), safari.close()]);
  server.close();
});

const line = (depth, tag, more = {}) => ({
  depth,
  tag,
  key: '',
  name: '',
  class: '',
  text: '',
  raw: false,
  given: [],
  style: [],
  hears: [],
  behavior: 'None',
  ...more,
});
const id = (name) => ({ key: name, given: [['id', name]] });

let keeps = false;
/** Plays twice: with ordinary elements, and with all that have a key as ones that are kept. */
function test(name, play) {
  for (const kept of [false, true])
    once(kept ? `${name}, in elements that are kept` : name, () => {
      keeps = kept;
      return play();
    });
}
const LOG = line(0, 'p', id('log'));

async function open(own = browser) {
  const page = await own.newPage({ viewport: { width: 600, height: 500 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.waitForFunction(() => window.show);
  /** Shows these lines, and gives one of them the focus in the same moment. */
  const show = (lines, focus) =>
    page.evaluate(
      ([all, focus]) => {
        window.show(all);
        if (focus) window.focusOn(focus);
      },
      [lines.map((own) => ({ ...own, kept: keeps && own.key !== '' })), focus]
    );
  const focused = () => page.evaluate(() => document.activeElement?.id);
  const log = () => page.locator('#log').textContent();
  const end = async () => {
    assert.deepEqual(errors, []);
    await page.close();
  };
  return { page, show, focused, log, end };
}

const dialog = (state = {}, inside = []) => [
  line(0, 'button', { ...id('opener'), text: 'Open' }),
  LOG,
  line(0, 'dialog', {
    ...id('dialog'),
    hears: ['Dismiss'],
    behavior: {
      $: 'Dialog',
      _0: {
        loading: false,
        asking: false,
        dirty: false,
        busy: false,
        disabled: false,
        destructive: false,
        invalid: '',
        reports: false,
        ...state,
      },
    },
  }),
  line(1, 'form', {}),
  line(2, 'div', { class: 'dialog-body' }),
  ...inside,
  ...[state.asking ? 'keep' : 'cancel'].map((name) =>
    line(2, 'button', {
      key: name,
      given: [
        ['id', name],
        ['type', 'button'],
        ['data-dismiss', ''],
      ],
      text: name,
    })
  ),
  line(2, 'button', {
    key: 'command',
    given: [
      ['id', 'command'],
      ['type', 'submit'],
      ...(state.disabled || state.busy ? [['disabled', '']] : []),
    ],
    text: 'Save',
  }),
];
const field = line(3, 'input', {
  key: 'field',
  given: [
    ['id', 'field'],
    ['value', 'name'],
  ],
});
const error = line(2, 'p', { ...id('problem'), class: 'dialog-error' });

test('a dialog starts on its field and gives the focus back', async () => {
  const { page, show, focused, end } = await open();
  await show(dialog().slice(0, 2));
  await page.focus('#opener');
  await show(dialog({}, [field]));
  assert.equal(await focused(), 'field');
  assert.equal(
    await page.evaluate(() => getSelection().toString() || 'name'),
    'name'
  );
  // Its middle is the middle of the window.
  const { top, height } = await page.evaluate(() => {
    const box = document.querySelector('dialog').getBoundingClientRect();
    return { top: box.top, height: box.height };
  });
  assert.ok(Math.abs(top - (500 - height) / 2) < 1);
  await show(dialog().slice(0, 2));
  assert.equal(await focused(), 'opener');
  await end();
});

test('who gets the focus back from a dialog hears nothing of it, as with React', async () => {
  const { page, show, focused, log, end } = await open();
  const [button, , ...own] = dialog({}, [field]);
  const opener = { ...button, hears: ['Focus'] };
  await show([opener, LOG]);
  await page.focus('#opener');
  await show([opener, LOG, ...own]);
  assert.equal(await log(), 'opener focus');
  // The page is still on its way from one tree to the next when the dialog closes.
  await show([opener, LOG]);
  assert.equal(await focused(), 'opener');
  assert.equal(await log(), 'opener focus');
  await page.evaluate(() => document.activeElement.blur());
  await page.focus('#opener');
  assert.equal(await log(), 'opener focus,opener focus');
  await end();
});

// Safari refuses that until somebody asks what the element looks like.
test('something new gets the focus while a dialog goes, in Safari too', async () => {
  const { page, show, focused, end } = await open(safari);
  const list = line(0, 'div', id('list'));
  const row = (name) =>
    line(1, 'button', { ...id(name), name, text: name, kept: keeps });
  await show([list, row('old'), LOG]);
  await page.focus('#old');
  await show([list, row('old'), ...dialog({}, [field]).slice(1)]);
  await page.evaluate(
    (lines) => {
      window.show(lines);
      window.focusOn('new');
    },
    [list, row('new'), LOG]
  );
  assert.equal(await focused(), 'new');
  await end();
});

// After a click, Safari shows no ring around what a program focuses, unless a dialog has given the focus back before.
test('a dialog gives the focus back before the button that opened it goes', async () => {
  const { page, show, focused, end } = await open(safari);
  const list = (name) => line(0, 'div', id(name));
  const own = line(1, 'button', { ...id('own'), name: 'own', text: 'own' });
  const before = [list('first'), own, list('second'), LOG];
  await show(before);
  await page.focus('#own');
  await show([...before, ...dialog({}, [field]).slice(2)]);
  await page.click('#cancel');
  await show([list('first'), list('second'), own, LOG], 'own');
  assert.equal(await focused(), 'own');
  assert.equal(await page.locator('#second :focus-visible').count(), 1);
  await end();
});

// A browser doesn't scroll to what has the focus already, so nobody may give it back before the program does.
test('the page scrolls to what goes elsewhere and gets the focus there', async () => {
  const row = (name) =>
    line(2, 'button', {
      ...id(name),
      name,
      text: name,
      style: [['display', 'block']],
      kept: keeps,
    });
  const list = (name, rows) => [line(1, 'div', id(name)), ...rows.map(row)];
  const area = (first, second) => [
    line(0, 'div', id('area')),
    ...list('first', first),
    ...list('second', second),
    LOG,
  ];
  const others = Array.from({ length: 40 }, (_, i) => `row ${i}`);
  for (const own of [browser, safari]) {
    const { page, show, focused, end } = await open(own);
    await show(area(['own'], others));
    await page.focus('#own');
    await page.evaluate(
      (lines) => {
        // The program is busy with the click then, so it shows the page only once for both.
        document.getElementById('own').onclick = () => {
          window.show(lines);
          window.focusOn('own');
        };
        window.press('own');
      },
      area([], [...others, 'own'])
    );
    assert.equal(await focused(), 'own');
    // Safari scrolls a moment after something has got the focus.
    await page.waitForFunction(() => {
      const [row, area] = ['own', 'area'].map((id) =>
        document.getElementById(id).getBoundingClientRect()
      );
      return row.bottom <= area.bottom;
    });
    await end();
  }
});

test('a dialog without a field starts on its command, or on the way out', async () => {
  const { show, focused, end } = await open();
  await show(dialog());
  assert.equal(await focused(), 'command');
  await show([LOG]);
  await show(dialog({ destructive: true }, [field]));
  assert.equal(await focused(), 'cancel');
  await show([LOG]);
  await show(dialog({ disabled: true }));
  assert.equal(await focused(), 'cancel');
  await end();
});

test('a dialog waits for what it shows', async () => {
  const { page, show, focused, end } = await open();
  await show(dialog({ loading: true }));
  assert.equal(await page.locator('dialog').evaluate((d) => d.open), false);
  await show(dialog({}, [field]));
  assert.equal(await page.locator('dialog').evaluate((d) => d.open), true);
  assert.equal(await focused(), 'field');
  await end();
});

test('Escape asks the program, unless a command is at work', async () => {
  const { page, show, log, end } = await open();
  await show(dialog({}, [field]));
  await page.keyboard.press('Escape');
  assert.equal(await log(), 'dialog dismiss');
  // Only the program closes it.
  assert.equal(await page.locator('dialog').evaluate((d) => d.open), true);
  await show(dialog({ busy: true }));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  // A browser can close it all the same, and says so a moment later. Then it opens again.
  await page.evaluate(() => new Promise((done) => setTimeout(done, 50)));
  await page.waitForFunction(() => document.querySelector('dialog').open);
  assert.equal(await log(), 'dialog dismiss');
  await show(dialog({ dirty: true }));
  await page.keyboard.press('Escape');
  assert.equal(await log(), 'dialog dismiss,dialog dismiss');
  await end();
});

test('a dialog at work that goes away stays away', async () => {
  const { page, show, focused, end } = await open();
  await show(dialog().slice(0, 2));
  await page.focus('#opener');
  await show(dialog({ busy: true }));
  await show(dialog().slice(0, 2));
  // The page says a moment later that the dialog has closed.
  await page.evaluate(() => new Promise((done) => setTimeout(done, 50)));
  assert.equal(await focused(), 'opener');
  await end();
});

test('a command that fails gets the focus back, and so does its field', async () => {
  const { page, show, focused, end } = await open();
  await show(dialog({}, []));
  await show(dialog({ busy: true }, []));
  await show(dialog({}, []));
  assert.equal(await focused(), 'command');
  await show(dialog({ invalid: 'Too long' }, [field, error]));
  assert.equal(await focused(), 'field');
  const given = (name) => page.locator('#field').getAttribute(name);
  assert.equal(await given('aria-invalid'), 'true');
  assert.equal(await given('aria-describedby'), 'problem');
  await show(dialog({}, [field]));
  assert.equal(await given('aria-invalid'), null);
  await end();
});

test('a dialog that asks keeps its size', async () => {
  const { page, show, focused, end } = await open();
  await show(dialog({ dirty: true, reports: true }, [field]));
  await show(dialog({ dirty: true, reports: true, asking: true }, [field]));
  assert.equal(await focused(), 'keep');
  const held = await page.locator('dialog').evaluate((d) => ({
    held: d.hasAttribute('data-held'),
    body: d.querySelector('.dialog-body').style.maxHeight,
    command: d.querySelector('[type=submit]').style.minWidth,
  }));
  assert.ok(held.held && held.body.endsWith('px') && held.command);
  await page.setViewportSize({ width: 500, height: 500 });
  await page.waitForFunction(
    () => !document.querySelector('dialog').hasAttribute('data-held')
  );
  await show(dialog({ dirty: true, reports: true }, [field]));
  assert.equal(await focused(), 'field');
  await end();
});

test('a dialog that has asked leaves the focus where someone went', async () => {
  const { page, show, focused, end } = await open();
  await show(dialog({ dirty: true, asking: true }, [field]));
  await page.focus('#command');
  await show(dialog({ dirty: true }, [field]));
  assert.equal(await focused(), 'command');
  await end();
});

const dropdown = (state, filler = 0) => [
  line(0, 'div', { ...id('area'), class: 'area' }),
  line(1, 'div', { key: 'filler', style: [['height', `${filler}px`]] }),
  line(1, 'div', {
    key: 'dropdown',
    class: 'dropdown',
    hears: ['Dismiss'],
    behavior: {
      $: 'Dropdown',
      _0: { open: false, last: false, within: 'area', ...state },
    },
  }),
  line(2, 'button', { ...id('button'), text: 'Menu' }),
  line(2, 'div', {
    key: 'menu',
    class: 'menu',
    given: [['id', 'menu'], ...(state.open ? [] : [['inert', '']])],
  }),
  ...['first', 'second', 'third'].map((name) =>
    line(3, 'button', { ...id(name), text: name, hears: ['Click'] })
  ),
  line(0, 'button', { ...id('outside'), text: 'Outside' }),
  LOG,
];

test('a menu opens with the focus on an item and closes elsewhere', async () => {
  const { page, show, focused, log, end } = await open();
  await show(dropdown({}));
  await show(dropdown({ open: true }));
  assert.equal(await focused(), 'first');
  await show(dropdown({}));
  await show(dropdown({ open: true, last: true }));
  assert.equal(await focused(), 'third');
  await page.click('#outside');
  // Once for the focus and once for the click.
  assert.equal(await log(), 'dropdown dismiss,dropdown dismiss');
  await show(dropdown({}));
  await page.click('#outside');
  assert.equal(await log(), 'dropdown dismiss,dropdown dismiss');
  await show(dropdown({ open: true }));
  await page.click('#second');
  // The button gets the focus first, so that a dialog can give it back.
  assert.equal(await focused(), 'button');
  assert.match(await log(), /dropdown dismiss,second click/);
  await end();
});

test('a menu opens upwards when that leaves more of it in sight', async () => {
  const { page, show, end } = await open();
  await show(dropdown({}, 250));
  await show(dropdown({ open: true }, 250));
  assert.equal(await page.locator('.menu[data-above]').count(), 1);
  await show(dropdown({}, 20));
  await show(dropdown({ open: true }, 20));
  assert.equal(await page.locator('.menu[data-above]').count(), 0);
  await end();
});

test('a floating menu stays in the window', async () => {
  const { page, show, focused, log, end } = await open();
  const menu = (place) => [
    LOG,
    line(0, 'button', { ...id('before'), text: 'Before' }),
    line(0, 'div', {
      key: 'floating',
      given: [
        ['id', 'floating'],
        ['popover', 'manual'],
        ['tabindex', '-1'],
      ],
      style: [['width', '200px']],
      hears: ['Dismiss'],
      behavior: { $: 'Floating', _0: { keyboard: false, ...place } },
    }),
    line(1, 'button', { ...id('item'), text: 'Item' }),
  ];
  const at = () =>
    page.locator('#floating').evaluate((n) => [n.offsetLeft, n.offsetTop]);
  await show(menu({ x: 50, y: 60 }));
  assert.deepEqual(await at(), [50, 60]);
  assert.equal(await focused(), 'floating');
  await show([LOG]);
  await show(menu({ x: 580, y: 2, keyboard: true }));
  assert.deepEqual(await at(), [380, 8]);
  assert.equal(await focused(), 'item');
  const { width, height } = page.viewportSize();
  // The event comes with the next frame, after the menu has heard of it.
  const resize = async (size) => {
    await page.evaluate(() => {
      window.resized = new Promise((done) =>
        addEventListener('resize', () => setTimeout(done), { once: true })
      );
    });
    await page.setViewportSize(size);
    await page.evaluate(() => window.resized);
  };
  await resize({ width: width - 20, height });
  assert.doesNotMatch(await log(), /floating dismiss/);
  await resize({ width: width - 20, height: height - 20 });
  assert.match(await log(), /floating dismiss/);
  await show([LOG]);
  await show(menu({ x: 50, y: 60 }));
  await page.mouse.click(10, 400);
  assert.equal((await log()).match(/floating dismiss/g).length, 2);
  await end();
});

test('a list opens below its field and shows its item', async () => {
  const { page, show, end } = await open();
  const list = (item) => [
    line(0, 'span', { key: 'picker' }),
    line(1, 'input', { ...id('size') }),
    line(1, 'div', {
      key: 'list',
      given: [
        ['id', 'list'],
        ['popover', 'manual'],
      ],
      style: [['overflow', 'auto']],
      behavior: { $: 'Below', item },
    }),
    ...Array.from({ length: 60 }, (_, i) =>
      line(2, 'div', { text: `${i}`, style: [['height', '20px']] })
    ),
    LOG,
  ];
  await show(list(0));
  const place = await page.evaluate(() => {
    const [a, b] = ['size', 'list'].map((name) =>
      document.getElementById(name).getBoundingClientRect()
    );
    return { gap: b.top - a.bottom, left: b.left, bottom: b.bottom };
  });
  assert.deepEqual(place.gap, 4);
  assert.ok(place.left === 4 && place.bottom <= 492);
  await show(list(50));
  assert.ok((await page.locator('#list').evaluate((n) => n.scrollTop)) > 400);
  await end();
});

test('a press in a list below a field leaves the focus there, though the list itself does not listen', async () => {
  const { page, show, log, end } = await open();
  await show([
    line(0, 'span', { key: 'picker' }),
    line(1, 'input', { ...id('size') }),
    line(1, 'div', {
      key: 'list',
      class: 'prevents',
      given: [
        ['id', 'list'],
        ['popover', 'manual'],
      ],
      behavior: { $: 'Below' },
      hears: ['MouseDown'],
      tells: true,
    }),
    line(2, 'button', { ...id('item'), text: 'An item' }),
    LOG,
  ]);
  await page.focus('#size');
  await page.hover('#item');
  await page.mouse.down();
  await page.mouse.up();
  const focused = () => page.evaluate(() => document.activeElement.id);
  assert.equal(await focused(), 'size');
  assert.match(await log(), /^list MouseDown/m);
  // Safari gives a tap beside an element that listens to that element.
  const devtools = await page.context().newCDPSession(page);
  const { result } = await devtools.send('Runtime.evaluate', {
    expression: 'document.getElementById("list")',
  });
  const { listeners } = await devtools.send('DOMDebugger.getEventListeners', {
    objectId: result.objectId,
  });
  assert.deepEqual(listeners, []);
  await page.mouse.move(400, 400);
  await page.mouse.down();
  await page.mouse.up();
  assert.notEqual(await focused(), 'size');
  await end();
});

/** An area that scrolls, with a text in it, and a window beside the word `guide`. */
const beside = (state, { above = 0, inside = [], ...size } = {}) => [
  line(0, 'button', { ...id('outside'), text: 'Outside' }),
  line(0, 'div', { ...id('area') }),
  line(1, 'div', { key: 'above', style: [['height', `${above}px`]] }),
  line(1, 'div', {
    key: 'text',
    name: 'text',
    given: [
      ['id', 'text'],
      ['tabindex', '0'],
    ],
    text: 'Read the guide today.',
  }),
  line(1, 'div', { key: 'below', style: [['height', '900px']] }),
  ...(state
    ? [
        line(0, 'section', {
          key: 'window',
          given: [
            ['id', 'window'],
            ['popover', 'auto'],
          ],
          style: Object.entries({ width: '200px', height: '60px', ...size }),
          hears: ['Dismiss'],
          behavior: {
            $: 'Beside',
            _0: {
              of: 'text',
              from: 9,
              to: 14,
              stays: false,
              room: 0,
              turn: 0,
              ...state,
            },
          },
        }),
        ...inside,
      ]
    : []),
  LOG,
];
/** Where the window is, or nothing when it is closed, and where the word is. */
const placed = (page) =>
  page.evaluate(() =>
    // What changes its place comes before the browser paints the second time.
    new Promise((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => done()))
    ).then(() => {
      const box = document.getElementById('window');
      const range = document.createRange();
      const text = document.getElementById('text').firstChild;
      range.setStart(text, 9);
      range.setEnd(text, 14);
      const word = range.getBoundingClientRect();
      if (!box?.matches(':popover-open')) return { open: false };
      const { left, top } = box.getBoundingClientRect();
      return {
        open: true,
        left: left - word.left,
        below: top - word.bottom,
        above: word.top - top - box.offsetHeight,
        top,
        origin: box.style.transformOrigin,
      };
    })
  );

test('a window opens beside its text and follows it', async () => {
  const { page, show, log, end } = await open();
  await show(beside({}));
  let at = await placed(page);
  assert.deepEqual(
    [at.left, at.below, at.origin],
    [0, 8, 'left top'],
    JSON.stringify(at)
  );
  // Scrolling moves it, and so does a text that moves because something above it has changed.
  await show(beside({}, { above: 250 }));
  await page.evaluate(() => (document.getElementById('area').scrollTop = 100));
  at = await placed(page);
  assert.ok(at.below === 8 && at.top > 150);
  // It is above the text where only that has room, and grows upwards there.
  await show(beside({}, { above: 250, height: '150px' }));
  await page.evaluate(() => (document.getElementById('area').scrollTop = 0));
  await page.setViewportSize({ width: 600, height: 400 });
  at = await placed(page);
  assert.ok(at.above === 8 && at.origin.startsWith('left bottom'));
  await show(beside({}, { above: 250, height: '170px' }));
  at = await placed(page);
  assert.equal(at.above, 8);
  await page.setViewportSize({ width: 600, height: 700 });
  at = await placed(page);
  assert.equal(at.below, 8);
  // It never leaves the window of the browser.
  await show(beside({}, { above: 250, width: '580px' }));
  at = await placed(page);
  assert.equal(await page.locator('#window').evaluate((n) => n.offsetLeft), 12);
  await show(beside());
  assert.equal(await log(), '');
  await end();
});

test('a window keeps room for a message', async () => {
  const { page, show, end } = await open();
  await page.setViewportSize({ width: 600, height: 400 });
  const message = line(1, 'p', {
    key: 'message',
    given: [['role', 'alert']],
    style: [
      ['height', '41px'],
      ['margin', '12px 0 0'],
    ],
  });
  const field = line(1, 'div', { key: 'field', style: [['height', '60px']] });
  const shown = (room, inside) =>
    beside({ room }, { above: 270, height: 'auto', inside });
  await show(shown(0, [field]));
  assert.equal((await placed(page)).below, 8);
  await show(shown(53, [field]));
  const before = await placed(page);
  assert.equal(before.above, 8 + 53);
  await show(shown(53, [field, message]));
  const after = await placed(page);
  assert.ok(after.top === before.top && after.above === 8);
  await end();
});

test('a window closes when its text is out of sight, unless it stays', async () => {
  const { page, show, log, end } = await open();
  await show(beside({ stays: true }));
  await page.evaluate(() => (document.getElementById('area').scrollTop = 200));
  assert.equal((await placed(page)).top, 8);
  await show(beside({ stays: false }));
  assert.deepEqual(await placed(page), { open: false });
  assert.equal(await log(), 'window dismiss');
  await end();
});

test('a window closes when someone goes elsewhere, and can open again at once', async () => {
  const { page, show, log, end } = await open();
  const item = line(1, 'button', { ...id('item'), text: 'Item' });
  await show(beside({}, { inside: [item] }));
  await page.focus('#item');
  await page.focus('#text');
  assert.ok((await placed(page)).open);
  await page.focus('#outside');
  assert.deepEqual(await placed(page), { open: false });
  assert.equal(await log(), 'window dismiss');
  // The browser closes it for a click on the text, before the program hears of that one.
  await page.evaluate(() => {
    const looks = document.head.appendChild(document.createElement('style'));
    looks.textContent =
      '@keyframes comes { from { opacity: 0 } } #window { animation: comes 20ms }';
    window.entrances = 0;
    document.addEventListener('animationstart', () => window.entrances++);
  });
  await show(beside({ turn: 1 }));
  assert.ok((await placed(page)).open);
  await page.waitForFunction(() => window.entrances === 1);
  await page.evaluate(
    (lines) => {
      document
        .getElementById('text')
        .addEventListener('click', () => window.show(lines), { once: true });
    },
    beside({ turn: 2 })
  );
  await page.click('#text', { position: { x: 5, y: 5 } });
  assert.ok((await placed(page)).open);
  await page.waitForFunction(() => window.entrances === 2);
  assert.equal(await log(), 'window dismiss');
  await page.click('#text', { position: { x: 5, y: 5 } });
  assert.deepEqual(await placed(page), { open: false });
  assert.equal(await log(), 'window dismiss,window dismiss');
  // One that is gone says nothing any more.
  await show(beside({ turn: 3 }));
  await show(beside());
  assert.equal(await log(), 'window dismiss,window dismiss');
  await end();
});

/** Rows of 30 pixels in an area that scrolls in 300 pixels. The first 50 belong to something else. */
const rows = (names) => [
  line(0, 'div', { ...id('area'), class: 'window' }),
  line(1, 'div', { key: 'above', style: [['height', '50px']] }),
  line(1, 'div', {
    ...id('rows'),
    name: 'rows',
    class: 'rows',
    style: [['padding-bottom', '20px']],
  }),
  ...names.map((name) =>
    line(2, 'button', {
      key: name,
      name,
      given: [['id', name]],
      style: [
        ['display', 'block'],
        ['width', '100px'],
        ['height', '30px'],
        ['padding', '0'],
        ['border', '0'],
      ],
      text: name,
      hears: ['Click', 'Drag'],
      behavior: {
        $: 'Draggable',
        _0: { area: 'rows', within: 'window', group: '#rows' },
      },
    })
  ),
  LOG,
];
const LETTERS = ['a', 'b', 'c'];

test('a row is dragged over others, and the click after that does nothing', async () => {
  const { page, show, log, end } = await open();
  await show(rows(LETTERS));
  const { mouse } = page;
  await mouse.move(10, 62);
  await mouse.down();
  // Until the pointer has gone 5 pixels, this can still be a click.
  await mouse.move(10, 66);
  await mouse.move(10, 90);
  // Below the last row, and then outside of the area.
  await mouse.move(10, 145);
  await mouse.move(10, 170);
  await mouse.move(10, 111);
  await mouse.up();
  assert.deepEqual((await log()).split(','), [
    'a press 12',
    'a move 90: b 80 0 own; rows 50 80',
    'a move 145: rows 50 80 own',
    'a move 170',
    'a move 111: c 110 0 own; rows 50 80',
    // Where it is released counts again.
    'a move 111: c 110 0 own; rows 50 80',
    'a drop',
  ]);
  await end();
});

test('a row is dragged over others that come later', async () => {
  const { page, show, log, end } = await open();
  // The browser doesn't get to paint.
  await page.evaluate(() => {
    window.requestAnimationFrame = () => 0;
    window.setTimeout = () => 0;
  });
  const [area, above, list, a, b, c] = rows(LETTERS);
  await show([
    line(0, 'div', { style: [['display', 'none']] }),
    ...Array.from({ length: 3000 }, () => line(1, 'i')),
    ...[area, above, list, a],
    line(2, 'div', {
      ...id('more'),
      name: 'more',
      style: [['height', '60px']],
      fillsLater: true,
    }),
    ...[b, c].map((row) => ({ ...row, depth: 3 })),
    LOG,
  ]);
  const count = () => page.evaluate(() => window.more.childElementCount);
  assert.equal(await count(), keeps ? 0 : 2);
  await page.mouse.move(10, 62);
  await page.mouse.down();
  assert.equal(await count(), keeps ? 0 : 2);
  await page.mouse.move(10, 90);
  await page.mouse.up();
  const place = 'a move 90: b 80 0 own; more 80 110; rows 50 80';
  assert.equal(await log(), ['a press 12', place, place, 'a drop'].join(','));
  await end();
});

test('a press without a drag is a click, and so is a key after a drag', async () => {
  const { page, show, log, end } = await open();
  await show(rows(LETTERS));
  await page.mouse.click(10, 60);
  await page.waitForFunction(() => /late/.test(document.body.textContent));
  assert.equal(await log(), 'a press 10,a stop,a click,late a');
  await page.mouse.move(10, 60);
  await page.mouse.down();
  await page.mouse.move(10, 100);
  await page.mouse.up();
  await page.focus('#a');
  await page.keyboard.press('Enter');
  await page.waitForFunction(
    () => document.body.textContent.match(/late/g).length === 2
  );
  assert.match(await log(), /a drop,a click,late a$/);
  await end();
});

test('while somebody drags a row, nobody can drag another one of the same group', async () => {
  const { page, show, log, end } = await open();
  await show(rows(LETTERS));
  await page.mouse.move(10, 60);
  await page.mouse.down();
  await page.mouse.move(10, 90);
  // A finger is a pointer of its own.
  await page.evaluate(() =>
    window.c.dispatchEvent(
      new PointerEvent('pointerdown', { pointerId: 7, isPrimary: true })
    )
  );
  await page.mouse.up();
  // The click on that one is taken for the end of the drag.
  await page.evaluate(() =>
    window.c.dispatchEvent(new PointerEvent('click', { detail: 1 }))
  );
  const place = 'a move 90: b 80 0 own; rows 50 80';
  assert.equal(await log(), ['a press 10', place, place, 'a drop'].join(','));
  await end();
});

test('Escape gives a drag up, and so does a row that goes away', async () => {
  const { page, show, log, end } = await open();
  await show(rows(LETTERS));
  const { mouse } = page;
  await mouse.move(10, 60);
  await mouse.down();
  await mouse.move(10, 100);
  await page.keyboard.press('Escape');
  await mouse.move(10, 110);
  await mouse.up();
  const before = await log();
  assert.match(before, /^a press 10,a move 100: [^,]*,a stop$/);
  await mouse.move(10, 60);
  await mouse.down();
  await mouse.move(10, 100);
  await show(rows(['b', 'c']));
  await mouse.move(10, 110);
  await mouse.up();
  // Nobody hears that it is over, because nobody is left who could.
  assert.match(
    (await log()).slice(before.length),
    /^,a press 10,a move 100: [^,]*$/
  );
  await end();
});

test('a drag at the edge scrolls until there is no more of the area', async () => {
  const { page, show, log, end } = await open();
  await show(rows(Array.from({ length: 20 }, (_, i) => `row${i}`)));
  const { mouse } = page;
  const scrolled = () => page.evaluate(() => window.area.scrollTop);
  await mouse.move(10, 60);
  await mouse.down();
  await mouse.move(10, 200);
  assert.equal(await scrolled(), 0);
  await mouse.move(10, 290);
  // The area ends at 50 + 20 * 30 + 20 pixels.
  await page.waitForFunction(() => window.area.scrollTop === 670 - 300);
  // Every step says what is below the pointer by then.
  assert.match(await log(), /move 290: rows -320 -290 own$/);
  await mouse.move(10, 2);
  // What is above the area stays out of sight.
  await page.waitForFunction(() => window.area.scrollTop === 50);
  await mouse.up();
  assert.match(await log(), /move 2: row0 [^,]*,row0 drop$/);
  await end();
});

test('a list says how far it is scrolled and how high it is', async () => {
  const { page, show, end } = await open();
  const list = (height) => [
    line(0, 'div', {
      ...id('list'),
      hears: ['Scroll'],
      style: [
        ['height', `${height}px`],
        ['overflow', 'auto'],
      ],
    }),
    line(1, 'div', { style: [['height', '900px']] }),
    LOG,
  ];
  const said = (text) =>
    page.waitForFunction(
      (text) => document.getElementById('log').textContent === text,
      text
    );
  // At once, so that the program knows which rows are in sight.
  await show(list(100));
  await said('list scroll 0 100');
  await page.evaluate(() => (window.list.scrollTop = 250));
  await said('list scroll 0 100,list scroll 250 100');
  await show(list(140));
  await said('list scroll 0 100,list scroll 250 100,list scroll 250 140');
  await end();
});
