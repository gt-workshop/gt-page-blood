// Dialogs, menus and lists in a real browser, because only one knows about focus and places.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { build, root } from './build.mjs';

const { chromium } = createRequire(join(root, 'apps/desktop/package.json'))(
  'playwright-core'
);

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
</script>`;
const server = createServer(async (request, response) => {
  if (request.url === '/')
    return response.setHeader('content-type', 'text/html').end(PAGE);
  const file = await readFile(join(dir, request.url)).catch(() => undefined);
  if (!file) return response.writeHead(404).end();
  response.setHeader('content-type', 'text/javascript').end(file);
});
await new Promise((done) => server.listen(0, 'localhost', done));
const browser = await chromium.launch({ channel: 'chrome' });
after(async () => {
  await browser.close();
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
const LOG = line(0, 'p', id('log'));

async function open() {
  const page = await browser.newPage({
    viewport: { width: 600, height: 500 },
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.waitForFunction(() => window.show);
  const show = (lines) => page.evaluate((all) => window.show(all), lines);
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
  line(2, 'button', {
    key: 'cancel',
    given: [
      ['id', 'cancel'],
      ['type', 'button'],
      ['data-dismiss', ''],
    ],
    text: 'Cancel',
  }),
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
  assert.equal(await focused(), 'cancel');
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
  await page.mouse.click(10, 400);
  assert.match(await log(), /floating dismiss/);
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
      behavior: { $: 'Draggable', _0: { area: 'rows', within: 'window' } },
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
    'a move 90: b 80 0 0 own; rows 50 80 3',
    'a move 145: rows 50 80 3 own',
    'a move 170',
    'a move 111: c 110 0 0 own; rows 50 80 3',
    // Where it is released counts again.
    'a move 111: c 110 0 0 own; rows 50 80 3',
    'a drop',
  ]);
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
  const scrolled = () => page.evaluate(() => area.scrollTop);
  await mouse.move(10, 60);
  await mouse.down();
  await mouse.move(10, 200);
  assert.equal(await scrolled(), 0);
  await mouse.move(10, 290);
  // The area ends at 50 + 20 * 30 + 20 pixels.
  await page.waitForFunction(() => area.scrollTop === 670 - 300);
  // Every step says what is below the pointer by then.
  assert.match(await log(), /move 290: rows -320 -290 20 own$/);
  await mouse.move(10, 2);
  // What is above the area stays out of sight.
  await page.waitForFunction(() => area.scrollTop === 50);
  await mouse.up();
  assert.match(await log(), /move 2: row0 [^,]*,row0 drop$/);
  await end();
});
