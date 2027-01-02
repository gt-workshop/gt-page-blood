// What the scenes in `typing.scenes` say about this system is what Chrome does here. Fields and documents of ours play the same
// scenes in Blood, for all systems.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { CHROME, playwright } from '../../../tools/bloodjs/test/chrome.mts';
import { isMac, keyOf, press } from './keys.mjs';

const COLUMN = { darwin: 0, win32: 1, linux: 2 }[process.platform];
const ESCAPES = { '\\n': '\n', '\\t': '\t', '\\u{a0}': '\u00a0' };
/** The scenes of each function in `scenes.blood`, with what there is after them on this system. */
const GROUPS = Object.fromEntries(
  readFileSync(new URL('../scenes/scenes.blood', import.meta.url), 'utf8')
    .split('pub fn ')
    .slice(1)
    .map((part) => [
      part.slice(0, part.indexOf('(')),
      [...part.matchAll(/^.*?\(((?:"[^"]*"(?:, )?){5})\)/gm)].map(([, row]) => {
        const [text, steps, ...seen] = [...row.matchAll(/"([^"]*)"/g)].map(
          ([, one]) =>
            one.replace(/\\(n|t|u\{a0\})/g, (escape) => ESCAPES[escape])
        );
        return { text, steps: steps.split(' '), seen: seen[COLUMN] };
      }),
    ])
);
/** In a document these are up to ProseMirror or to our program, or the same scenes say something about fields alone. */
const ONLY_FIELDS = [
  ...['directions', 'words_in_fields', 'double_clicks', 'deleted_words'],
  ...['undone', 'menus', 'menus_in_fields', 'past'],
];
const ONLY_DOCUMENTS = ['words_in_documents'];
const ONLY_PAGES = ['menus_in_pages'];
/**
 * These are also for text of a page that can only be read. It has no cursor, so keys without Shift do nothing there, and
 * everything is more than this text.
 */
const ALSO_PAGES = [
  ...['directions', 'presses_inside', 'crossings', 'growing'],
  ...['double_clicks', 'menus', 'past'],
];
const isForPages = (step) => /^(?:Shift\+|press:|drag:|menu:)/.test(step);
/** These say how many lines are above those that can be seen, before and after the steps. */
const SCROLLED = 'reveals';
const [LINES, IN_SIGHT] = [60, 20];

/** Which key does what, as in `steps.blood`. */
function keyFor(name) {
  const [, shift = '', what, way] = /^(Shift\+)?(\w+?)([<>]?)$/.exec(name);
  const of = (back, on) => (way === '<' ? back : on);
  const [word, menu] = isMac ? ['Alt+', 'Meta+'] : ['Control+', 'Control+'];
  const [left, up] = [
    of('ArrowLeft', 'ArrowRight'),
    of('ArrowUp', 'ArrowDown'),
  ];
  const key = {
    Letter: left,
    Word: word + left,
    Line: up,
    Paragraph: word + up,
    LineEnd: isMac ? menu + left : of('Home', 'End'),
    TextEnd: menu + (isMac ? up : of('Home', 'End')),
    // Without Option, a Mac only scrolls by a page.
    Page: (isMac && !shift ? word : '') + of('PageUp', 'PageDown'),
    Delete: of('Backspace', 'Delete'),
    DeleteWord: word + of('Backspace', 'Delete'),
    Undo: `${menu}z`,
    All: `${menu}a`,
  }[what];
  return keyOf(shift + key);
}

const [LEFT, TOP, LINE] = [100, 100, 30];
const PAGE = `<!doctype html><meta charset=utf-8><style>
  body { margin: 0 } p { margin: 0 }
  #it, #x { font: 20px/${LINE}px monospace; position: absolute }
  #it { left: ${LEFT - 21}px; top: ${TOP - 21}px; width: 1000px; height: 300px; border: 1px solid; margin: 0; padding: 20px;
    box-sizing: content-box; white-space: pre-wrap; resize: none; outline: none }
  input#it { height: ${LINE}px }
  #it.scrolled { top: 0; height: ${IN_SIGHT * LINE}px; padding-block: 0; overflow-y: auto }
</style><div id=room></div><span id=x style="top: 600px">${'x'.repeat(100)}</span>`;

/** Runs in the page: shows a text with something selected in it, and gives the width of a letter. */
function show({ text, anchor, head, way, top, kind }) {
  const isPage = kind === 'page';
  const it = document.createElement(isPage ? 'div' : kind);
  it.id = 'it';
  it.spellcheck = false;
  if (top !== undefined) it.className = 'scrolled';
  document.getElementById('room').replaceChildren(it);
  const width = document.getElementById('x').getBoundingClientRect().width;
  if (kind !== 'div' && !isPage) {
    it.value = text;
    it.focus();
    it.setSelectionRange(Math.min(anchor, head), Math.max(anchor, head), way);
    it.scrollTop = top ?? 0;
    return width / 100;
  }
  if (!isPage) it.contentEditable = 'true';
  for (const line of text.split('\n')) {
    const p = it.appendChild(document.createElement('p'));
    p.append(line || document.createElement('br'));
  }
  it.focus();
  const place = (at) => {
    for (const { firstChild, textContent } of it.children) {
      if (at <= textContent.length) return [firstChild, at];
      at -= textContent.length + 1;
    }
  };
  getSelection().setBaseAndExtent(...place(anchor), ...place(head));
  it.scrollTop = top ?? 0;
  return width / 100;
}
/** Runs in the page: the text, what is selected, and how far it is scrolled. */
function look() {
  const it = document.getElementById('it');
  const top = it.scrollTop;
  if (it.value !== undefined) {
    const { value: text, selectionStart: from, selectionEnd: to } = it;
    return { text, from, to, way: it.selectionDirection, top };
  }
  const all = [...it.children];
  const startOf = (p) =>
    all
      .slice(0, all.indexOf(p))
      .reduce((n, one) => n + one.textContent.length + 1, 0);
  const text = all.map((p) => p.textContent).join('\n');
  const place = (node, offset) => {
    // Three clicks select up to what comes after the text.
    if (!it.contains(node)) return text.length;
    const before = document.createRange();
    const p = all.find((one) => one.contains(node)) ?? all[offset];
    before.setStart(p, 0);
    if (p.contains(node)) before.setEnd(node, offset);
    return startOf(p) + `${before}`.length;
  };
  const { anchorNode, anchorOffset, focusNode, focusOffset, direction } =
    getSelection();
  const ends = [place(anchorNode, anchorOffset), place(focusNode, focusOffset)];
  const [from, to] = [Math.min(...ends), Math.max(...ends)];
  return { text, from, to, way: direction, top };
}

/** Reads a text with its signs, as `Shown.read` does. */
function read(signed) {
  const [before, ...rest] = signed.split('|');
  const ends = [before.length];
  let [text, way] = [before, 'none'];
  for (const [i, part] of rest.entries()) {
    const isMoving = !part && i + 1 < rest.length;
    if (isMoving) way = ends.length === 1 && i === 0 ? 'backward' : 'forward';
    else {
      ends.push(text.length);
      text += part;
    }
  }
  const [from, to] = [ends[1], ends.at(-1)];
  const [anchor, head] = way === 'backward' ? [to, from] : [from, to];
  return { text, anchor, head, way };
}
/** The same for a text that scrolls: `5/10` is the start of line 5, while ten lines are above those in sight. */
function readLines(place) {
  const [line, above] = place.split('/').map(Number);
  const text = Array.from({ length: LINES }, (_, i) => `${i + 10}`).join('\n');
  const at = line * 3;
  return { text, anchor: at, head: at, way: 'none', top: above * LINE };
}
/** Writes what `look` has found with its signs. */
function write({ text, from, to, way }) {
  const [start, end] = [text.slice(0, from), text.slice(to)];
  if (from === to) return `${start}|${end}`;
  const sign = (moving) => (way === moving ? '||' : '|');
  const inside = text.slice(from, to);
  return start + sign('backward') + inside + sign('forward') + end;
}

/** What there is in Chrome after a scene, in an element of this kind. */
async function play(page, devtools, { text, steps }, kind, isScrolled) {
  // Fields of a page share what can be undone.
  await page.goto('http://localhost/');
  const start = isScrolled ? readLines(text) : read(text);
  const width = await page.evaluate(show, { ...start, kind });
  let time = Date.now() / 1000;
  const mouse = (type, at, button, clickCount, modifiers) =>
    devtools.send('Input.dispatchMouseEvent', {
      ...{ type, ...at, button, clickCount, modifiers },
      buttons:
        type === 'mouseReleased' ? 0 : { left: 1, right: 2, none: 0 }[button],
      timestamp: (time += 0.02),
    });
  const spot = (place) => {
    const [letter, line = 0] = place.split(',').map(Number);
    return { x: LEFT + (letter + 0.25) * width, y: TOP + (line + 0.5) * LINE };
  };
  const nextFrame = () =>
    page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done))
        )
    );
  for (const step of steps) {
    time += 2;
    const [, what, from, to, clicks = 1, held] =
      /^(\w+):(\d+(?:,-?\d+)?)(?:-(\d+(?:,-?\d+)?))?(?:\*(\d))?(\+Shift)?$/.exec(
        step
      ) ?? [];
    if (!what) await press(page, devtools, keyFor(step));
    else {
      const [at, end] = [spot(from), to && spot(to)];
      const button = what === 'menu' ? 'right' : 'left';
      const modifiers = held ? 8 : 0;
      await mouse('mouseMoved', at, 'none', 0, modifiers);
      for (let n = 1; n <= clicks; n++) {
        await mouse('mousePressed', at, button, n, modifiers);
        if (n < clicks || !end)
          await mouse('mouseReleased', at, button, n, modifiers);
      }
      if (end) {
        const middle = { x: (at.x + end.x) / 2, y: (at.y + end.y) / 2 };
        for (const point of [middle, end])
          await mouse('mouseMoved', point, button, 0, modifiers);
        await mouse('mouseReleased', end, button, Number(clicks), modifiers);
      }
    }
    await nextFrame();
  }
  const seen = await page.evaluate(look);
  // Letters are less high than their line, and only their edges come to those of what is seen.
  return isScrolled ? `${Math.round((seen.top / LINE) * 2) / 2}` : write(seen);
}

// A page with a menu of the browser never goes away, and somebody at this computer could see it.
const wanted = Object.entries(GROUPS).filter(
  ([name]) => !name.includes('menus') || process.env.CI
);
/** Each scene with each kind of element that it says something about. */
const TASKS = wanted.flatMap(([name, scenes]) => {
  assert.ok(scenes.length, `no scenes in ${name}`);
  return scenes.flatMap((scene) => {
    const isScrolled = name === SCROLLED;
    const isLine = !isScrolled && !scene.text.includes('\n');
    const fields = ['textarea', ...(isLine ? ['input'] : [])];
    const isAlsoPages =
      ALSO_PAGES.includes(name) && scene.steps.every(isForPages);
    const kinds = ONLY_PAGES.includes(name)
      ? ['page']
      : [
          ...(ONLY_DOCUMENTS.includes(name) ? [] : fields),
          ...(ONLY_FIELDS.includes(name) ? [] : ['div']),
          ...(isAlsoPages ? ['page'] : []),
        ];
    return kinds.map((kind) => ({ name, scene, kind, isScrolled }));
  });
});
const AT_ONCE = 8;

test('scenes in Chrome', async (t) => {
  const { chromium } = playwright;
  const server = await chromium.launchServer({ executablePath: CHROME });
  after(() => server.kill());
  const browser = await chromium.connect(server.wsEndpoint());
  const [left, found] = [[...TASKS], []];
  const work = async () => {
    const context = await browser.newContext({
      viewport: { width: 1300, height: 800 },
    });
    await context.route('**/*', (route) =>
      route.fulfill({ contentType: 'text/html', body: PAGE })
    );
    const page = await context.newPage();
    const devtools = await context.newCDPSession(page);
    for (let task; (task = left.shift()); ) {
      const { name, scene, kind, isScrolled } = task;
      const is = await play(page, devtools, scene, kind, isScrolled);
      if (is === scene.seen) continue;
      const [was, got, not] = [scene.text, is, scene.seen].map((text) =>
        JSON.stringify(text)
      );
      const steps = scene.steps.join(' ');
      found.push(
        `${name} in a ${kind}: ${was} ${steps} gives ${got} and not ${not}`
      );
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  t.diagnostic(`${TASKS.length} scenes`);
  assert.deepEqual(found, []);
});
