// Plays sessions in Chrome, and says what its field holds after every step. See sessions.mjs for what a session is.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { FONTS } from '../../lines/native/test/chrome.mjs';
import { root } from '../../lines/native/test/ours.mjs';

const PAGE = `<!doctype html><meta charset=utf-8><style>
  @font-face { font-family: 'Katagami Text'; src: url(/fonts/${FONTS.text}); font-weight: 100 900 }
  @font-face { font-family: 'Katagami Mono'; src: url(/fonts/${FONTS.mono}); font-weight: 100 700 }
  html, body { margin: 0 }
  #it { position: absolute; left: 100px; top: 100px; border: 1px solid; margin: 0; box-sizing: content-box; resize: none }
</style><input id=first><div id=room></div>`;
/** Where the border of the field ends. */
const INSIDE = 101;

// Playwright has no command for these keys, or another one than a Mac has.
const COMMANDS = {
  'Shift+PageUp': 'MovePageUpAndModifySelection',
  'Shift+PageDown': 'MovePageDownAndModifySelection',
  'Alt+PageUp': 'MovePageUp',
  'Alt+PageDown': 'MovePageDown',
  'Control+v': 'MovePageDown',
  'Control+Shift+v': 'MovePageDownAndModifySelection',
  'Control+Enter': 'InsertLineBreak',
};
const nameOf = ({ key, shift, ctrl, alt, meta }) =>
  [ctrl && 'Control', alt && 'Alt', shift && 'Shift', meta && 'Meta', key]
    .filter(Boolean)
    .join('+');

/** Presses a key as somebody at a Mac would. */
export async function press(page, devtools, step) {
  const name = nameOf(step);
  if (!COMMANDS[name]) return page.keyboard.press(name);
  const { key } = step;
  const event = {
    key,
    code: key.length > 1 ? key : 'KeyV',
    windowsVirtualKeyCode: { Enter: 13, PageUp: 33, PageDown: 34 }[key] ?? 86,
    modifiers: (step.alt ? 1 : 0) + (step.ctrl ? 2 : 0) + (step.shift ? 8 : 0),
  };
  const held = name.split('+').slice(0, -1);
  for (const one of held) await page.keyboard.down(one);
  await devtools.send('Input.dispatchKeyEvent', {
    type: 'rawKeyDown',
    ...event,
    commands: [COMMANDS[name]],
  });
  await devtools.send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
  for (const one of held.reverse()) await page.keyboard.up(one);
}

/** Presses the key for a letter. Playwright only has those of an American keyboard. */
async function type(page, devtools, text) {
  if (text < '\x7f') return page.keyboard.press(text);
  const event = { text, key: text, unmodifiedText: text };
  await devtools.send('Input.dispatchKeyEvent', { type: 'keyDown', ...event });
  await devtools.send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
}

/**
 * Opens Chrome as it is on a screen with `scale` pixels to a CSS pixel. Scrolling isn't animated, so that there is an
 * answer after every step.
 */
export async function openChrome(scale = 2) {
  const { chromium } = createRequire(join(root, 'apps/desktop/package.json'))(
    'playwright-core'
  );
  const browser = await chromium.launch({
    channel: 'chrome',
    args: [
      `--force-device-scale-factor=${scale}`,
      '--window-size=900,700',
      '--hide-scrollbars',
      '--disable-smooth-scrolling',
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
    const body = await readFile(join(root, 'apps/page/public', pathname)).catch(
      () => undefined
    );
    return body
      ? route.fulfill({ contentType: 'font/woff2', body })
      : route.fulfill({ status: 404 });
  });
  return { open: () => openPage(context), close: () => browser.close() };
}

async function openPage(context) {
  const page = await context.newPage();
  const devtools = await context.newCDPSession(page);
  return {
    page,
    devtools,
    /** Plays until `goesOn` says no to what the field holds after a step. */
    play: async (session, goesOn = () => true) => {
      await begin(page);
      await page.evaluate(show, session);
      const seen = [];
      const corner = { x: INSIDE + session.before, y: INSIDE + session.over };
      for (const step of session.steps) {
        await act(page, devtools, step, corner);
        seen.push(await page.evaluate(look, step.kind === 'drag'));
        if (goesOn(seen.at(-1), seen.length - 1)) continue;
        await point(devtools, 'mouseReleased', corner, { button: 'left' });
        break;
      }
      return seen;
    },
  };
}

/**
 * Every session has the same on the clipboard and as what Control and K have cut. All fields of a page share what can be
 * undone, so every session also has a page of its own.
 */
async function begin(page) {
  await page.goto('http://localhost/');
  await page.evaluate(() => {
    const first = document.getElementById('first');
    first.value = 'first';
    first.focus();
    first.setSelectionRange(0, 0);
    return navigator.clipboard.writeText('copied');
  });
  await page.keyboard.press('Control+k');
  await page.goto('http://localhost/');
  await page.evaluate(() =>
    Promise.all(
      ['16px "Katagami Text"', '16px "Katagami Mono"'].map((font) =>
        document.fonts.load(font)
      )
    )
  );
}

/** Does a step. Points are counted from `corner`. */
async function act(page, devtools, step, corner) {
  const at = { x: corner.x + step.x, y: corner.y + step.y };
  switch (step.kind) {
    case 'key':
      return press(page, devtools, step);
    case 'write':
      return step.isTyped
        ? type(page, devtools, step.text)
        : page.keyboard.insertText(step.text);
    case 'press':
      corner.pressed = Date.now() / 1000;
      corner.clicks = step.clicks;
      await point(devtools, 'mouseMoved', at, { timestamp: corner.pressed });
      return point(devtools, 'mousePressed', at, {
        button: 'left',
        buttons: 1,
        clickCount: step.clicks,
        modifiers: step.extends ? 8 : 0,
        timestamp: corner.pressed,
      });
    case 'drag':
      // Chrome begins to scroll with the second move.
      for (const ms of [step.ms, step.ms + 1])
        await point(devtools, 'mouseMoved', at, {
          button: 'left',
          buttons: 1,
          timestamp: corner.pressed + ms / 1000,
        });
      return;
    case 'release':
      return point(devtools, 'mouseReleased', at, {
        button: 'left',
        clickCount: corner.clicks,
      });
    case 'mark':
      return devtools.send('Input.imeSetComposition', {
        text: step.text,
        selectionStart: step.from,
        selectionEnd: step.to,
      });
    case 'commit':
      if (step.text) return page.keyboard.insertText(step.text);
      return devtools.send('Input.imeSetComposition', {
        text: '',
        selectionStart: 0,
        selectionEnd: 0,
      });
    default:
      return page.evaluate(tell, step);
  }
}

const point = (devtools, type, at, more) =>
  devtools.send('Input.dispatchMouseEvent', { type, ...at, ...more });

/** Runs in the page: what a program does with the field. */
function tell({ kind, text, from, to }) {
  const it = document.getElementById('it');
  /** The character that is after this share of the text. */
  const at = (share) => {
    const i = Math.floor(it.value.length * share);
    return /[\udc00-\udfff]/.test(it.value[i] ?? '') ? i - 1 : i;
  };
  if (kind === 'set') it.value = text ?? it.value;
  else if (kind === 'select') it.setSelectionRange(at(from), at(to));
  else if (kind === 'leave') it.blur();
  else if (kind === 'return') it.focus();
  else if (kind === 'copied') return navigator.clipboard.writeText(text);
}

/** Runs in the page: puts a field there. */
function show(session) {
  const room = document.getElementById('room');
  const it = document.createElement(session.isLong ? 'textarea' : 'input');
  it.id = 'it';
  const s = it.style;
  s.fontFamily = session.isMono ? "'Katagami Mono'" : "'Katagami Text'";
  s.fontSize = `${session.size}px`;
  s.fontWeight = session.weight;
  s.letterSpacing = `${session.spacing}px`;
  s.lineHeight =
    session.lineHeight === null ? 'normal' : `${session.lineHeight}px`;
  s.textAlign = session.align;
  s.width = `${session.width}px`;
  s.height = `${session.height}px`;
  s.padding = `${session.over}px ${session.after}px ${session.under}px ${session.before}px`;
  it.readOnly = session.isFixed;
  if (session.most !== null) it.maxLength = session.most;
  room.replaceChildren(it);
  it.value = session.text;
  window.log = [];
  for (const type of ['input', 'select', 'change'])
    it.addEventListener(type, () => window.log.push(type));
  it.addEventListener('dragstart', (event) => event.preventDefault());
  it.focus();
  it.setSelectionRange(it.value.length, it.value.length);
}

/** Runs in the page: what the field holds once the next frame is shown, or once it has stopped to scroll. */
async function look(scrolls) {
  const it = document.getElementById('it');
  const frame = () => new Promise((done) => requestAnimationFrame(done));
  await frame();
  await frame();
  const where = () =>
    [it.scrollLeft, it.scrollTop, it.selectionStart, it.selectionEnd].join();
  for (let still = 0, last = where(); scrolls && still < 4; still++) {
    await frame();
    if (last !== (last = where())) still = 0;
  }
  const events = window.log;
  window.log = [];
  return {
    text: it.value,
    from: it.selectionStart,
    to: it.selectionEnd,
    way: it.selectionStart === it.selectionEnd ? 'none' : it.selectionDirection,
    left: it.scrollLeft,
    top: it.scrollTop,
    hasChanged: events.includes('input'),
    hasSelected: events.includes('select'),
    most: [it.scrollWidth - it.clientWidth, it.scrollHeight - it.clientHeight],
  };
}
