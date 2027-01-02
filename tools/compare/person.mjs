// What a person does in a scene. They find things by what they are and what they're called, look at the page for a
// second after each step, and use a real mouse, keyboard or finger.
import { android } from './android.mjs';
import { bounce, finger } from './finger.mjs';
import { HERE } from './systems.mjs';

/** How long a person waits after a step, in the time of the page. */
const PACE = 1000;
/** The time between two keys of someone who types. */
export const KEY = 50;
const PATIENCE = 5000;
/** For how long the browser shows what somebody has just touched in another color, by a clock of its own. */
const LIT = 400;

/** Where a text is: in the document if it's there, otherwise anywhere in the page. Runs in the page. */
function locate({ text, nth, within }) {
  const roots = within
    ? [within]
    : ['[role="textbox"][aria-multiline="true"]', 'body'];
  let pieces;
  let at = -1;
  for (const root of roots.map((where) => document.querySelector(where))) {
    if (!root || at >= 0) continue;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    pieces = [];
    let all = '';
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const box = node.parentElement;
      if (!box.checkVisibility({ visibilityProperty: true })) continue;
      if (box.closest('script, style, select')) continue;
      pieces.push({ node, from: all.length });
      all += node.data;
    }
    for (let i = 0; i <= nth; i++) {
      at = all.indexOf(text, at + 1);
      if (at < 0) break;
    }
  }
  if (at < 0) return undefined;
  const point = (offset, isEnd) => {
    const piece = pieces.findLast(({ from }) =>
      isEnd ? from < offset : from <= offset
    );
    return [piece.node, offset - piece.from];
  };
  const range = document.createRange();
  range.setStart(...point(at, false));
  range.setEnd(...point(at + text.length, true));
  const start = range.startContainer.parentElement;
  const visible = start.getBoundingClientRect();
  const hasScrolled = visible.top < 0 || visible.bottom > innerHeight;
  if (hasScrolled) start.scrollIntoView({ block: 'center' });
  const rects = [...range.getClientRects()].filter((rect) => rect.width);
  if (!rects.length) return undefined;
  const plain = ({ left, right, top, bottom }) => ({
    left,
    right,
    top,
    bottom,
  });
  return { first: plain(rects[0]), last: plain(rects.at(-1)), hasScrolled };
}

/** Whether a point is in text that is marked. Runs in the page. */
function isMarked({ x, y }) {
  const marked = getSelection();
  if (!marked.rangeCount || marked.isCollapsed) return false;
  return [...marked.getRangeAt(0).getClientRects()].some(
    ({ left, right, top, bottom }) =>
      x >= left && x <= right && y >= top && y <= bottom
  );
}

/** What has the focus, in a few words. Runs in the page. */
function focused() {
  const element = document.activeElement;
  if (!element || element === document.body) return 'the page';
  const { x, y, width, height } = element.getBoundingClientRect();
  const name =
    element.getAttribute('aria-label') ||
    element.textContent.trim().replaceAll(/\s+/g, ' ').slice(0, 40) ||
    element.title;
  const box = [x, y, width, height].map(Math.round).join(' ');
  return `${element.localName} ${JSON.stringify(name)} at ${box}`;
}

/** Whether all films have come to a place where they stay. They begin by themselves. Runs in the page. */
function stands() {
  return [...document.querySelectorAll('video')].every(
    ({ error, paused, seeking, currentTime }) =>
      error || (paused && !seeking && currentTime > 0)
  );
}

export function person({
  page,
  devtools,
  time,
  clipboard,
  outside,
  log,
  isApple,
  hasFinger,
  isComposing,
}) {
  const { mouse, keyboard } = page;
  let files;

  const after = (options) => time.pass(options?.time ?? PACE);

  /**
   * An element by its role and name. `in` says inside of which other one, as [role, name]. A page inside of the page is
   * a `frame`.
   */
  function find(role, name, { in: place, nth } = {}) {
    const inside = place ? find(...place) : page;
    if (role === 'frame') return inside.frameLocator(`iframe[title="${name}"]`);
    const named = name === undefined ? {} : { name, exact: true };
    const found = inside.getByRole(role, named);
    return nth === undefined ? found : found.nth(nth);
  }

  /** The place of a text, such as a word of the document. `side` is start, middle or end. */
  async function word(text, { nth = 0, within, side = 'middle' } = {}) {
    const started = performance.now();
    for (let isCalm = false; ; ) {
      const at = await page.evaluate(locate, { text, nth, within });
      // A component gets its controls once it can be seen, and what is behind them moves.
      if (at?.hasScrolled && !isCalm) {
        await time.pass(0);
        isCalm = true;
        continue;
      }
      if (at) {
        const { first, last } = at;
        if (side === 'start')
          return { x: first.left + 0.5, y: (first.top + first.bottom) / 2 };
        if (side === 'end')
          return { x: last.right - 0.5, y: (last.top + last.bottom) / 2 };
        return {
          x: (first.left + first.right) / 2,
          y: (first.top + first.bottom) / 2,
        };
      }
      if (performance.now() - started > PATIENCE)
        throw new Error(`There is no text “${text}” in the page`);
      await time.calm();
    }
  }

  /** A place to point at: [role, name, options], { text }, or { x, y }. */
  async function place(target) {
    if (Array.isArray(target)) {
      const found = find(...target);
      await found.scrollIntoViewIfNeeded({ timeout: PATIENCE });
      const box = await found.boundingBox();
      const at = target[2]?.at;
      return at
        ? { x: box.x + at.x, y: box.y + at.y }
        : { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }
    return 'text' in target ? word(target.text, target) : target;
  }

  const keys = (text) => text.replaceAll('Mod', isApple ? 'Meta' : 'Control');

  let touched = -Infinity;
  /** Waits until the last touch is so many real milliseconds ago. */
  async function sinceTouch(ms) {
    const left = ms - (performance.now() - touched);
    if (left > 0) await new Promise((resolve) => setTimeout(resolve, left));
  }
  /** The browser measures the time between two taps itself, and would take two steps for a double tap. */
  async function asFinger(act) {
    await sinceTouch(400);
    await act();
    touched = performance.now();
  }

  async function holding(names, act) {
    for (const name of names ?? []) await keyboard.down(keys(name));
    await act();
    for (const name of names?.toReversed() ?? []) await keyboard.up(keys(name));
  }

  /**
   * Lets the window have the keys or not. Without a window on the screen, the browser only takes them away from one that
   * is minimized, which still shows everything here. Electron has one on the screen.
   */
  async function turn(isOn) {
    if (page.turnWindow) await page.turnWindow(isOn);
    else {
      const { windowId } = await devtools.send('Browser.getWindowForTarget');
      await devtools.send('Browser.setWindowBounds', {
        windowId,
        bounds: { windowState: isOn ? 'normal' : 'minimized' },
      });
    }
    await devtools.send('Emulation.setFocusEmulationEnabled', {
      enabled: isOn,
    });
    const started = performance.now();
    while ((await page.evaluate(() => document.hasFocus())) !== isOn) {
      if (performance.now() - started > PATIENCE)
        throw new Error(
          `The window ${isOn ? 'has no' : 'still has the'} focus`
        );
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }

  async function press(at, { times = 1, button = 'left', holding: held } = {}) {
    await holding(held, async () => {
      await mouse.move(at.x, at.y);
      await mouse.click(at.x, at.y, { button, clickCount: times });
    });
  }

  const steps = {
    page,
    find,

    /** Clicks an element. */
    async click(role, name, options = {}) {
      const found = find(role, name, options);
      await found.click({
        timeout: PATIENCE,
        button: options.button,
        clickCount: options.times,
        position: options.at,
        modifiers: options.holding?.map(keys),
      });
      await after(options);
    },

    /**
     * Clicks a text, which is looked for in the document first. `side` puts the caret before or after it, and `within`
     * is a selector for looking somewhere else.
     */
    async clickText(text, options = {}) {
      await press(await word(text, options), options);
      await after(options);
    },

    /** Clicks a point of the window. */
    async clickAt(x, y, options = {}) {
      await press({ x, y }, options);
      await after(options);
    },

    async hover(role, name, options = {}) {
      const at = await place([role, name, options]);
      await mouse.move(at.x, at.y);
      await after(options);
    },

    async hoverText(text, options = {}) {
      const at = await word(text, options);
      await mouse.move(at.x, at.y);
      await after(options);
    },

    /** Moves the mouse to a point, such as with something that `drag` has left in its hand. */
    async move(x, y, options) {
      await mouse.move(x, y);
      await after(options);
    },

    /** Selects from one text to the end of another by dragging over them. */
    async select(from, to = from, options = {}) {
      const start = await word(from, { ...options, side: 'start' });
      const end = await word(to, { ...options, side: 'end' });
      await mouse.move(start.x, start.y);
      await mouse.down();
      await mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2);
      await mouse.move(end.x, end.y);
      await mouse.up();
      await after(options);
    },

    /**
     * Drags from one place to another: [role, name], { text } or { x, y }. `over` lists places on the way, and
     * `drop: false` keeps the button down. Dragging from text that is marked takes that text along.
     */
    async drag(from, to, { over = [], drop = true, ...options } = {}) {
      let at = await place(from);
      await mouse.move(at.x, at.y);
      const takesText = await page.evaluate(isMarked, at);
      await holding(options.holding, async () => {
        await mouse.down();
        // The browser only takes marked text along after 150 ms, by a clock of its own, and the editor marks anew once
        // the mouse is more than 8 pixels away.
        if (takesText) {
          await new Promise((resolve) => setTimeout(resolve, 200));
          await mouse.move(at.x + 5, at.y);
          await time.pass(KEY);
        }
        for (const target of [...over, to]) {
          const end = await place(target);
          for (let part = 0.25; part <= 1; part += 0.25) {
            await mouse.move(
              at.x + (end.x - at.x) * part,
              at.y + (end.y - at.y) * part
            );
            await time.pass(KEY);
          }
          at = end;
        }
        if (drop) await mouse.up();
      });
      await after(options);
    },

    /** Drags something from another program to a place: `{ text, html }`. `drop: false` doesn't let it go yet. */
    async dragIn(content, to, { drop = true, ...options } = {}) {
      const { x, y } = await place(to);
      const TYPES = { text: 'text/plain', html: 'text/html' };
      const data = {
        items: Object.entries(content).map(([type, text]) => ({
          mimeType: TYPES[type],
          data: text,
        })),
        // It may be copied, and nothing else.
        dragOperationsMask: 1,
      };
      for (const type of ['dragEnter', 'dragOver', ...(drop ? ['drop'] : [])]) {
        await devtools.send('Input.dispatchDragEvent', { type, x, y, data });
        await time.pass(KEY);
      }
      await after(options);
    },

    /** Lets the mouse button go. */
    async drop(options) {
      await mouse.up();
      await after(options);
    },

    /** Presses keys together, such as Mod+b. `times` presses them again. */
    async press(combination, options = {}) {
      for (let i = 0; i < (options.times ?? 1); i++) {
        if (i) await time.pass(KEY);
        await keyboard.press(keys(combination));
      }
      await after(options);
    },

    /** Keeps a key down, also during other steps, until `keyUp`. Doing it again is how a key that is held repeats itself. */
    async keyDown(key) {
      await keyboard.down(keys(key));
    },
    async keyUp(key) {
      await keyboard.up(keys(key));
    },

    /** Types a text, key by key. */
    async type(text, options = {}) {
      for (const character of text) {
        if (character === '\n') await keyboard.press('Enter');
        else
          await keyboard.press(character).catch(async (error) => {
            // A character that no key has.
            if (!/Unknown key/.test(error.message)) throw error;
            await keyboard.insertText(character);
          });
        await time.pass(KEY);
      }
      await after(options);
    },

    /**
     * Presses Tab again and again, and notes where the focus goes each time. `back` holds Shift. The next capture has
     * the list.
     */
    async walk(times, { back = false, ...options } = {}) {
      for (let i = 0; i < times; i++) {
        await keyboard.press(back ? 'Shift+Tab' : 'Tab');
        await time.pass(KEY);
        log.push(`Tab goes to ${await page.evaluate(focused)}`);
      }
      await after(options);
    },

    /** Writes with an input method, as for Japanese: each text replaces the one before, and the last one stays. */
    async compose(...texts) {
      const last = texts.pop();
      await steps.beginToCompose(...texts);
      await devtools.send('Input.insertText', { text: last });
      await after();
    },
    /** The same without an end, so the last text can still become another one. */
    async beginToCompose(...texts) {
      for (const text of texts) {
        await devtools.send('Input.imeSetComposition', {
          text,
          selectionStart: text.length,
          selectionEnd: text.length,
        });
        await time.pass(KEY);
      }
    },

    /** Replaces what is in a field. */
    async write(role, name, text, options = {}) {
      await find(role, name, options).click({ timeout: PATIENCE });
      await keyboard.press(keys('Mod+a'));
      await steps.type(text, options);
    },

    /**
     * Pastes what another program copied: `{ text, html }` and so on, or a text. Without any, pastes what was copied
     * before.
     */
    async paste(content, options = {}) {
      if (content)
        await clipboard.write(
          typeof content === 'string' ? { text: content } : content
        );
      await page.bringToFront();
      const held = ['Mod', ...(options.plain ? ['Shift'] : [])];
      // Which command a key stands for depends on the system that runs the browser, so name it. A browser on Linux or Windows
      // knows the keys of these two itself, and would do both.
      const isKnown = HERE !== 'mac' && !isApple;
      const command = options.plain ? 'pasteAndMatchStyle' : 'paste';
      const key = {
        key: options.plain ? 'V' : 'v',
        code: 'KeyV',
        windowsVirtualKeyCode: 86,
        modifiers: (isApple ? 4 : 2) + (options.plain ? 8 : 0),
      };
      await holding(held, async () => {
        await devtools.send('Input.dispatchKeyEvent', {
          ...key,
          type: 'rawKeyDown',
          commands: isKnown ? [] : [command],
        });
        await devtools.send('Input.dispatchKeyEvent', {
          ...key,
          type: 'keyUp',
        });
      });
      await after(options);
    },

    /** Chooses an option of a native select. */
    async choose(role, name, option, options = {}) {
      await find(role, name, options).selectOption(
        { label: option },
        { timeout: PATIENCE }
      );
      await after(options);
    },

    /** The files that the person picks the next time that the page asks for some. */
    bring(...list) {
      files = list.map(({ name, type = 'text/plain', text, bytes }) => ({
        name,
        mimeType: type,
        buffer: bytes ? Buffer.from(bytes) : Buffer.from(text),
      }));
    },

    /** Turns the wheel over an element or a point. */
    async scroll(target, by, options = {}) {
      const at = await place(target);
      await mouse.move(at.x, at.y);
      await mouse.wheel(0, by);
      await bounce();
      await after(options);
    },

    async resize(width, height, options) {
      await page.setViewportSize({ width, height });
      await after(options);
    },

    /** Prints the page, and notes which texts are on the paper. The next capture has them. */
    async print(options) {
      await page.evaluate(() => {
        const note = () => (window.__still.paper = document.body.innerText);
        addEventListener('afterprint', note, { once: true });
      });
      await page.pdf({ format: 'A4' });
      const texts = await page.evaluate(() => window.__still.paper);
      log.push(`on paper: ${texts.replaceAll(/\s*\n\s*/g, ' · ')}`);
      await after(options);
    },

    /** Only waits. */
    wait: (ms) => time.pass(ms),

    /**
     * Waits until no film runs any more and the controls in it stand still. Both go by the browser's own clock, and not by
     * that of the page.
     */
    async watch(options) {
      const hurry = (playbackRate) =>
        devtools.send('Animation.setPlaybackRate', { playbackRate });
      const rest = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      await hurry(1);
      const started = performance.now();
      while (!(await page.evaluate(stands))) {
        if (performance.now() - started > PATIENCE)
          throw new Error('The film never ends');
        await rest(50);
      }
      await rest(700);
      await hurry(0);
      await after(options);
    },

    /** Comes before a picture: nothing looks touched any more, and the page is calm. */
    async calm() {
      await sinceTouch(LIT);
      await time.calm();
    },

    /** Lets the computer sleep. When it wakes up, everything that was due in that time happens at once. */
    async sleep(ms, options) {
      await time.sleep(ms);
      await after(options);
    },

    /**
     * Says goodbye to the page before it's gone. What a page asks while it goes away gets past everything that could
     * answer it, so this lets it ask a moment before.
     */
    async leave() {
      await page.evaluate(() =>
        dispatchEvent(new PageTransitionEvent('pagehide'))
      );
      await time.calm();
    },

    async go(address, options) {
      await steps.leave();
      await page.goto(new URL(address, page.url()).href, {
        waitUntil: 'commit',
      });
      await after(options);
    },

    async reload(options) {
      await steps.leave();
      await page.reload({ waitUntil: 'commit' });
      await after(options);
    },

    /** Quits the app and opens it again. */
    async restart(options) {
      time.host.start();
      await page.evaluate(() => sessionStorage.clear());
      await steps.reload(options);
    },

    async back(options) {
      await steps.leave();
      await page.goBack({ waitUntil: 'commit' });
      await after(options);
    },

    /** Goes to another program. The window stays where it is and shows everything, but the keys go elsewhere now. */
    async goAway(options) {
      await turn(false);
      await after(options);
    },

    /**
     * Comes back to the window from another program, such as the browser in which something had to be done. Without
     * `goAway` before it, the page only hears of it.
     */
    async comeBack(options) {
      if (await page.evaluate(() => document.hasFocus()))
        await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      else await turn(true);
      await after(options);
    },

    /** Changes what the system prefers, such as { media: 'print' } or { forcedColors: 'active' }. */
    async prefer(settings, options) {
      await page.emulateMedia(settings);
      await after(options);
    },

    /** Touches an element with a finger. */
    async tap(role, name, options = {}) {
      await asFinger(() =>
        find(role, name, options).tap({
          timeout: PATIENCE,
          position: options.at,
        })
      );
      await after(options);
    },

    /**
     * Puts a finger on a place, holds it there for some time and lets go. With `to` the finger moves there first.
     */
    async touch(from, { to, hold = 0, ...options } = {}) {
      const at = await place(from);
      const send = (type, point) =>
        devtools.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: point ? [point] : [],
        });
      await asFinger(async () => {
        await send('touchStart', at);
        await time.pass(hold);
        if (to) {
          const end = await place(to);
          for (let part = 0.1; part <= 1.001; part += 0.1) {
            await send('touchMove', {
              x: at.x + (end.x - at.x) * part,
              y: at.y + (end.y - at.y) * part,
            });
            await time.pass(16);
          }
        }
        await send('touchEnd');
      });
      await after(options);
    },

    /**
     * Lets the app around the page tell it something: a command of its `menu`, the state of an `update`, to look for one
     * because somebody has asked for that in the menu (`settings`), or whether the shortcut was `added`. See ./page/app.mjs.
     */
    async tell(kind, value, options) {
      await page.evaluate(
        ([kind, value]) => window.__app.tell(kind, value),
        [kind, value]
      );
      await after(options);
    },

    /** Loses the connection to the network, also to the app's own server, or gets it back. */
    async connect(isOn, options) {
      outside.isOffline = !isOn;
      if (isOn) outside.complete();
      await page.context().setOffline(!isOn);
      await after(options);
    },

    /** Waits until something can be seen. A step that looks for it waits by itself. */
    async see(role, name, options = {}) {
      await find(role, name, options).waitFor({ timeout: PATIENCE });
      await time.calm();
    },

    /** Keeps the answers of an address back, or lets them go. A scene's `holds` are kept back from the beginning. */
    hold: (address) => outside.hold(address),
    async release(address, options) {
      outside.release(address, options);
      await after(options);
    },

    /** What an address answers from now on. Without an answer, it says again what it said at first. */
    answer: (address, answer) => outside.change(address, answer),
  };

  page.on('filechooser', (chooser) => {
    log.push(
      `asks for ${chooser.isMultiple() ? 'files' : 'a file'}${files ? '' : ', and gets none'}`
    );
    if (files) void chooser.setFiles(files);
    else
      void chooser
        .element()
        .dispatchEvent('cancel')
        .catch(() => {});
    files = undefined;
  });

  // In place of the steps above, so that the other ones that are made of these use a finger too.
  const tools = { steps, place, word, after, asFinger, page, devtools, time };
  if (hasFinger) Object.assign(steps, finger({ ...tools, pace: KEY }));
  if (isComposing) Object.assign(steps, android({ ...tools, pace: KEY }));
  return steps;
}
