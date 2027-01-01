// Plays sessions in Chrome with the same program in a page, and says what it shows after every step. See sessions.mjs for
// what a session is.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { press } from '../../../typing/test/keys.mjs';
import { FONTS } from '../../../lines/native/test/chrome.mjs';
import { root } from './ours.mjs';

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

let built;
/** The folder with the program for a page, which is built once. */
function buildPage() {
  if (built) return built;
  built = mkdtempSync(join(tmpdir(), 'view-page-'));
  process.on('exit', () => rmSync(built, { recursive: true, force: true }));
  execFileSync(
    join(root, 'tools/bloodjs/bloodjs'),
    ['build', 'view.dom.trial', '--emit', 'js', '--fast', '-o', built],
    { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] }
  );
  return built;
}

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
/**
 * What starts a Chrome whose bars stay, as on every system but a Mac with a trackpad. That takes a setting as an argument,
 * which counts for nobody else. Playwright refuses it, so a script adds it. Chrome also takes its value for an address, which
 * it can't find then.
 */
function withBars() {
  if (process.platform !== 'darwin') return { channel: 'chrome' };
  const executablePath = join(buildPage(), 'chrome.sh');
  writeFileSync(
    executablePath,
    `#!/bin/sh
exec '${CHROME}' -AppleShowScrollBars Always '--host-resolver-rules=MAP * ~NOTFOUND' "$@"
`,
    { mode: 0o755 }
  );
  return { executablePath };
}

/**
 * Opens Chrome as it is on a screen with two pixels to a CSS pixel, where scrolling isn't animated. It has no bars unless
 * they should stay.
 */
export async function openChrome({ bars = false } = {}) {
  const dir = buildPage();
  const { chromium } = createRequire(join(root, 'apps/desktop/package.json'))(
    'playwright-core'
  );
  const browser = await chromium.launch({
    ...(bars ? withBars() : { channel: 'chrome' }),
    ignoreDefaultArgs: ['--hide-scrollbars'],
    args: [
      '--force-device-scale-factor=2',
      '--window-size=1200,1000',
      '--disable-smooth-scrolling',
      ...(bars ? [] : ['--hide-scrollbars']),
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
      : [dir, 'text/javascript'];
    const body = await readFile(join(folder, pathname)).catch(() => undefined);
    return body
      ? route.fulfill({ contentType, body })
      : route.fulfill({ status: 404 });
  });
  return { open: () => openPage(context), close: () => browser.close() };
}

async function openPage(context) {
  const page = await context.newPage();
  const devtools = await context.newCDPSession(page);
  const problems = [];
  page.on('pageerror', (problem) => problems.push(problem.message));
  return {
    page,
    devtools,
    /** Plays until `goesOn` says no to what the page shows after a step. */
    play: async (session, goesOn = () => true) => {
      await resize(devtools, session);
      await page.goto('http://localhost/');
      await page.waitForFunction(() => window.tell);
      await page.evaluate(begin, session.css);
      const seen = [];
      const mouse = { x: 0, y: 0, clicks: 1, pressed: 0 };
      for (const step of session.steps) {
        const isPicture = step.kind === 'picture';
        if (!isPicture) await act(page, devtools, step, mouse);
        seen.push(await page.evaluate(look));
        if (isPicture) seen.at(-1).picture = await takePicture(devtools);
        if (problems.length > 0)
          throw new Error(`The page failed: ${problems.join('; ')}`);
        if (!goesOn(seen.at(-1), seen.length - 1)) break;
      }
      // Nothing stays pressed for the next session.
      await point(devtools, 'mouseReleased', mouse, { button: 'left' });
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
      // The window of the system counts in sixteenths of a point. Nobody can press beside it.
      const within = (n, size) =>
        step.what === 'move' ? n : Math.min(Math.max(n, 0), size - 1);
      const x = within(Math.trunc((left + step.x) * 16) / 16, width);
      const y = within(Math.trunc((top + step.y) * 16) / 16, height);
      const isThere = mouse.isHere && mouse.x === x && mouse.y === y;
      Object.assign(mouse, { x, y, isHere: true });
      const button = BUTTONS[step.button];
      if (step.what === 'move')
        return point(devtools, 'mouseMoved', mouse, {
          modifiers,
          ...(mouse.isDown ? { button: 'left', buttons: 1 } : {}),
        });
      if (step.what === 'down') mouse.clicks = step.clicks;
      mouse.isDown = step.what === 'down';
      if (mouse.isDown && !isThere)
        await point(devtools, 'mouseMoved', mouse, { modifiers });
      return point(
        devtools,
        mouse.isDown ? 'mousePressed' : 'mouseReleased',
        mouse,
        {
          button,
          buttons: mouse.isDown ? [1, 4, 2][step.button] : 0,
          clickCount: mouse.clicks,
          modifiers,
        }
      );
    }
    case 'wheel':
      return point(devtools, 'mouseWheel', mouse, {
        deltaX: step.x,
        deltaY: step.y,
      });
    case 'resize':
      return resize(devtools, step);
    case 'wait':
      return page.waitForTimeout(step.ms);
    default:
      // A window without a screen is always the one in which people work.
      throw new Error(`Chrome can't play ${step.kind}`);
  }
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
    const isField =
      e.localName === 'textarea' ||
      (e.localName === 'input' &&
        !/^(checkbox|radio|range|file|hidden|button|submit|reset|color)$/.test(
          e.type
        ));
    if (isField)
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
    open: all
      .filter((e) => e.matches('dialog:modal, :popover-open, select:open'))
      .map((e) => e.id)
      .sort(),
    places,
    fields,
    scrolled,
    log: news,
  };
}
