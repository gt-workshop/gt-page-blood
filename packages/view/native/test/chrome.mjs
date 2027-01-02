// Plays sessions in Chrome with the same program in a page, and says what it shows after every step. See sessions.mjs for
// what a session is.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CHROME, playwright } from '../../../../tools/bloodjs/test/chrome.mts';
import { withBars } from '../../../../tools/compare/native/bars.mjs';
import { press } from '../../../typing/test/keys.mjs';
import { FONTS } from '../../../lines/native/test/chrome.mjs';
import { root } from './ours.mjs';
import { AS_ELSEWHERE, Fingers } from './touching.mjs';

const PAGE = `<!doctype html><meta charset=utf-8><style>
  @font-face { font-family: 'Katagami Text'; src: url(/fonts/${FONTS.text}); font-weight: 100 900 }
  @font-face { font-family: 'Katagami Text'; src: url(/fonts/${FONTS.italic}); font-weight: 100 900; font-style: italic }
  @font-face { font-family: 'Katagami Mono'; src: url(/fonts/${FONTS.mono}); font-weight: 100 700 }
</style><style id=sheet></style><div id=root></div><script type=module>
  import * as trial from '/view/dom/trial.js';
  const program = trial.start(document.getElementById('root'));
  window.tell = ($, _0) => trial.send(program, { $, _0 });
  window.log = () => trial.log(program);
</script>`;

/** The folder with the program for a page. */
const built = mkdtempSync(join(tmpdir(), 'view-page-'));
process.on('exit', () => rmSync(built, { recursive: true, force: true }));
execFileSync(
  join(root, 'tools/bloodjs/bloodjs'),
  ['build', 'view.dom.trial', '--emit', 'js', '--fast', '-o', built],
  { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] }
);

/**
 * Opens Chrome as it is on a screen with so many pixels to a CSS pixel, where scrolling isn't animated. It has no bars unless
 * they should stay, and a touch screen only with `fingers`.
 */
export async function openChrome({
  bars = false,
  fingers = false,
  pixels = 2,
} = {}) {
  const browser = await playwright.chromium.launch({
    // Playwright hides the bars by itself, and would take out the same argument of ours too.
    ...(bars && { ignoreDefaultArgs: ['--hide-scrollbars'] }),
    executablePath: bars ? withBars(CHROME) : CHROME,
    args: [
      '--host-resolver-rules=MAP * ~NOTFOUND',
      `--force-device-scale-factor=${pixels}`,
      '--window-size=1200,1000',
      '--disable-smooth-scrolling',
      ...(fingers ? AS_ELSEWHERE : []),
    ],
  });
  const context = await browser.newContext({
    viewport: null,
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  await context.route('**/*', async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/')
      return route.fulfill({ contentType: 'text/html', body: PAGE });
    const [folder, contentType] = pathname.startsWith('/fonts/')
      ? [join(root, 'apps/page/public'), 'font/woff2']
      : [built, 'text/javascript'];
    const body = await readFile(join(folder, pathname)).catch(() => undefined);
    return body
      ? route.fulfill({ contentType, body })
      : route.fulfill({ status: 404 });
  });
  return {
    open: () => openPage(context),
    /** An empty page beside the others. */
    blank: () => context.newPage(),
    close: () => browser.close(),
  };
}

async function openPage(context) {
  const page = await context.newPage();
  const devtools = await context.newCDPSession(page);
  const fingers = new Fingers(devtools);
  const problems = [];
  page.on('pageerror', (problem) => problems.push(problem.message));
  return {
    page,
    devtools,
    /** Plays until `goesOn` says no to what the page shows after a step. */
    play: async (session, goesOn = () => true) => {
      await resize(devtools, session);
      await fingers.listen(session.fingers);
      await page.goto('http://localhost/');
      await page.waitForFunction(() => window.tell);
      await page.evaluate(begin, session.css);
      const seen = [];
      const mouse = { x: 0, y: 0, clicks: 1, pressed: 0, fingers };
      for (const step of session.steps) {
        const isPicture = step.kind === 'picture';
        const wasDown = mouse.isDown;
        if (!isPicture) await act(page, devtools, step, mouse);
        seen.push(await page.evaluate(look));
        seen.at(-1).isHeld =
          (wasDown || mouse.isDown) && performance.now() - mouse.since > HOLDS;
        if (isPicture) seen.at(-1).picture = await takePicture(devtools);
        if (problems.length > 0)
          throw new Error(`The page failed: ${problems.join('; ')}`);
        if (!(await goesOn(seen.at(-1), seen.length - 1))) break;
      }
      // Nothing stays pressed for the next session.
      await point(devtools, 'mouseReleased', mouse, { button: 'left' });
      await fingers.leave();
      return seen;
    },
  };
}
/** Gives the page a size, and leaves everything else as it is. */
const resize = (devtools, { width, height }) =>
  devtools.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 0,
    mobile: false,
  });

async function takePicture(devtools) {
  const { data } = await devtools.send('Page.captureScreenshot', {
    format: 'png',
    optimizeForSpeed: true,
  });
  return Buffer.from(data, 'base64');
}

const point = (devtools, type, at, more) =>
  devtools.send('Input.dispatchMouseEvent', {
    type,
    x: at.x,
    y: at.y,
    ...more,
  });
const BUTTONS = ['left', 'middle', 'right'];
/** After so many milliseconds under the same press, a bar goes on by itself. */
const HOLDS = 250;
/** The window of the system counts in sixteenths of a point. */
const told = (n) => Math.trunc(n * 16) / 16;

/** Does a step. */
async function act(page, devtools, step, mouse) {
  const modifiers =
    (step.alt ? 1 : 0) +
    (step.ctrl ? 2 : 0) +
    (step.meta ? 4 : 0) +
    (step.shift ? 8 : 0);
  switch (step.kind) {
    case 'show':
      return page.evaluate((lines) => window.tell('Show', lines), step.lines);
    case 'ask':
      return page.evaluate((want) => window.tell('Ask', want), step.want);
    case 'swap':
      return page.evaluate(({ lines, want }) => {
        window.tell('Show', lines);
        window.tell('Ask', want);
      }, step);
    case 'key': {
      if (step.phase === 'press') {
        await press(page, devtools, step);
        // After the last stop Chrome goes on in its own toolbar. The window of an app begins again, as after another Tab.
        if (step.key === 'Tab' && (await page.evaluate(hasLeft)))
          await press(page, devtools, step);
        return;
      }
      const held = ['shift', 'ctrl', 'alt', 'meta'].filter((k) => step[k]);
      if (held.length > 0) throw new Error('Only a key alone can be held');
      // Another one while it is down comes again, as when it is held.
      return step.phase === 'up'
        ? page.keyboard.up(step.key)
        : page.keyboard.down(step.key);
    }
    case 'mouse': {
      const { left, top, width, height } = await page.evaluate(
        placeOf,
        step.at
      );
      // Nobody can press beside the window.
      const within = (n, size) =>
        step.what === 'move' ? n : Math.min(Math.max(n, 0), size - 1);
      const x = within(told(left + step.x), width);
      const y = within(told(top + step.y), height);
      const isThere = mouse.isHere && mouse.x === x && mouse.y === y;
      Object.assign(mouse, { x, y, isHere: true });
      const button = BUTTONS[step.button];
      // No time passes here while a button is down, unless a session says so. After a while Chrome would drag what is selected.
      if (!mouse.isDown) mouse.timestamp = Date.now() / 1000;
      const { timestamp } = mouse;
      if (step.what === 'move')
        return point(devtools, 'mouseMoved', mouse, {
          modifiers,
          ...(mouse.isDown ? { button: 'left', buttons: 1, timestamp } : {}),
        });
      const goesDown = step.what !== 'up';
      if (goesDown)
        Object.assign(mouse, { clicks: step.clicks, since: performance.now() });
      mouse.isDown = step.what === 'down';
      if (goesDown && !isThere)
        await point(devtools, 'mouseMoved', mouse, { modifiers });
      const turn = (type, buttons) =>
        point(devtools, type, mouse, {
          ...{ button, buttons, modifiers, timestamp },
          clickCount: mouse.clicks,
        });
      // With both, neither waits for the other.
      return Promise.all([
        goesDown && turn('mousePressed', [1, 4, 2][step.button]),
        !mouse.isDown && turn('mouseReleased', 0),
      ]);
    }
    case 'wheel':
      return point(devtools, 'mouseWheel', mouse, {
        deltaX: step.x,
        deltaY: step.y,
      });
    case 'touch': {
      const { left, top } = await page.evaluate(placeOf, step.at);
      mouse.isHere = false;
      return mouse.fingers.play(step, told(left + step.x), told(top + step.y));
    }
    case 'resize':
      return resize(devtools, step);
    case 'edit':
      return step.action === 'Copy'
        ? copy(page, devtools, mouse)
        : page.keyboard.press('Meta+a');
    case 'wait':
      mouse.timestamp += step.ms / 1000;
      return page.waitForTimeout(step.ms + mouse.fingers.ahead());
    default:
      // A window without a screen is always the one in which people work.
      throw new Error(`Chrome can't play ${step.kind}`);
  }
}

/**
 * Asks for what Chrome would copy, without touching a clipboard: whoever drags what is selected gets the same text. Nothing is
 * known about it when nobody can begin to drag there.
 */
async function copy(page, devtools, mouse) {
  const at = await page.evaluate(findSelected);
  if (!at) return;
  const timestamp = Date.now() / 1000;
  const held = { button: 'left', buttons: 1, clickCount: 1 };
  Object.assign(mouse, { x: at[0], y: at[1], isHere: false });
  await point(devtools, 'mouseMoved', mouse, {});
  await point(devtools, 'mousePressed', mouse, { ...held, timestamp });
  for (const by of [3, 9])
    await point(
      devtools,
      'mouseMoved',
      { ...mouse, x: mouse.x + by },
      { ...held, timestamp: timestamp + 0.5 + by / 100 }
    );
  await point(devtools, 'mouseReleased', mouse, {
    ...held,
    buttons: 0,
    timestamp: timestamp + 1,
  });
}
/** Runs in the page: where a selected letter is that somebody can drag, if anything is selected. */
function findSelected() {
  const all = getSelection();
  window.copied = all.toString() === '' ? '' : null;
  if (all.rangeCount === 0) return undefined;
  const range = all.getRangeAt(0);
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const node = texts.currentNode;
    const around = node.parentElement;
    if (!range.intersectsNode(node) || around.closest('button, label, a'))
      continue;
    const part = document.createRange();
    part.setStart(node, node === range.startContainer ? range.startOffset : 0);
    part.setEnd(
      node,
      node === range.endContainer ? range.endOffset : node.length
    );
    for (const { left, top, width, height } of part.getClientRects()) {
      const at = [left + width / 4, top + height / 2];
      if (width > 2 && document.elementFromPoint(...at) === around) return at;
    }
  }
  return undefined;
}

/** Runs in the page: where the corner of an element is, or of the window, and how large that is. */
function placeOf(id) {
  const { left, top } = id
    ? document.getElementById(id).getBoundingClientRect()
    : { left: 0, top: 0 };
  return { left, top, width: innerWidth, height: innerHeight };
}

/** Runs in the page: whether a Tab has left it. Some pages get the focus back at once. */
async function hasLeft() {
  if (!window.isOut) return false;
  for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
  return document.activeElement === document.body;
}

/** Runs in the page: gives it a stylesheet, once its fonts are there. */
async function begin(css) {
  document.getElementById('sheet').textContent = css;
  await Promise.all(
    [
      '16px "Katagami Text"',
      'italic 16px "Katagami Text"',
      '16px "Katagami Mono"',
    ].map((font) => document.fonts.load(font))
  );
  window.known = 0;
  window.addEventListener('blur', ({ target }) => {
    if (target === window) window.isOut = true;
  });
  // Nothing comes of dragging text or a link here, but it says what a copy of it would be.
  window.addEventListener('dragstart', (event) => {
    window.copied = event.dataTransfer.getData('text/plain');
    window.markup = event.dataTransfer.getData('text/html');
    if (!event.target.draggable || event.target.matches('a'))
      event.preventDefault();
  });
}

/** Runs in the page: what it shows once the next frames are there. */
async function look() {
  // Some events are tasks of their own, such as the one for a popover that has closed, and a frame can come before them.
  await new Promise((done) => setTimeout(done));
  const frame = () => new Promise((done) => requestAnimationFrame(done));
  await frame();
  await frame();
  const all = [...document.querySelectorAll('#root [id]')];
  const nameOf = (e) =>
    !e || e === document.body ? '' : e.id || (e.localName ?? '');
  const round = (n) => Math.round(n * 1000) / 1000;
  const focused = document.activeElement;
  const isField = (e) =>
    e?.localName === 'textarea' ||
    (e?.localName === 'input' &&
      !/^(checkbox|radio|range|file|hidden|button|submit|reset|color)$/.test(
        e.type
      ));
  // For the page, what is selected in a field is the place before that. This stays where it was when the page changes.
  const isInField = () => {
    const { isCollapsed, anchorNode, anchorOffset } = getSelection();
    const said = String(getSelection());
    return (
      isCollapsed &&
      (isField(anchorNode?.childNodes[anchorOffset]) ||
        fields.some(
          ({ text, from, to }) => from < to && text.slice(from, to) === said
        ))
    );
  };
  const saysAll = () =>
    ![...document.querySelectorAll('input, select, textarea, [alt]')].some(
      (e) => getSelection().containsNode(e, true)
    );
  const log = window.log();
  const fields = [];
  const places = [];
  const scrolled = [];
  for (const e of all) {
    if (e.getClientRects().length === 0) continue;
    const at = e.getBoundingClientRect();
    places.push({
      id: e.id,
      x: round(at.x),
      y: round(at.y),
      w: round(at.width),
      h: round(at.height),
    });
    if (isField(e))
      fields.push({
        id: e.id,
        text: e.value,
        from: e.selectionStart ?? 0,
        to: e.selectionEnd ?? 0,
      });
    if (e.scrollLeft || e.scrollTop)
      scrolled.push({
        id: e.id,
        x: round(e.scrollLeft),
        y: round(e.scrollTop),
        w: 0,
        h: 0,
      });
  }
  const news = log.slice(window.known);
  window.known = log.length;
  const { isOut } = window;
  window.isOut = false;
  return {
    // Whether somebody was elsewhere for a moment, such as in Chrome's own toolbar.
    isOut,
    focus: nameOf(focused),
    // What people see of it. Nothing else has an outline in these pages.
    isShown:
      !!nameOf(focused) && getComputedStyle(focused).outlineStyle !== 'none',
    wrong: focused.validationMessage ?? '',
    open: [...document.querySelectorAll('#root *')]
      .filter((e) => e.matches('dialog:modal, :popover-open, select:open'))
      .map(nameOf)
      .sort(),
    places,
    fields,
    // What is selected on the page. A field says that by itself. Only a copy has what the controls say in between.
    selected: isInField() ? '' : saysAll() ? String(getSelection()) : null,
    copied: window.copied ?? null,
    markup: window.markup ?? '',
    scrolled,
    log: news,
  };
}
