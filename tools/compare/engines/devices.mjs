// An iPhone and an iPad, where every browser has Safari's engine. Playwright's engine lays a page out as on such a screen and
// makes touches of taps, so a walk can go through both versions with a finger too. It has no moves of a finger.
import { createRequire } from 'node:module';
import { keyboard } from '../page/keyboard.mjs';
import { findScrollers } from '../random-finger.mjs';
import { locate } from '../random.mjs';
import { SYSTEMS } from '../systems.mjs';
import { click, fill, inText, loadAgain, look, one, write } from './walks.mjs';

const { devices } = createRequire(
  new URL('../../../apps/web/package.json', import.meta.url)
)('playwright-core');

const byFinger = (page) => ({
  page,
  press: ({ x, y }) => page.touchscreen.tap(x, y),
});

/** The keys that are on the screen as long as somebody can write, and some of a keyboard that an iPad can have. */
const ON_SCREEN = ['Enter', 'Enter', 'Space', 'Backspace', 'Backspace'];
const BESIDE = [
  ...['ArrowDown', 'ArrowUp', 'Tab', 'Shift+Tab', 'Enter', 'Space'],
  ...['Escape', 'ControlOrMeta+z'],
];
const FAR = [-700, -250, -60, 60, 250, 250, 700, 2000];

/** Something that somebody does with a finger. */
function touch(dice) {
  const [what, which, other] = dice.list(3, () => dice.roll());
  const written = inText(dice);
  const end = dice.list(2, () => dice.roll());
  return {
    name: 'something',
    async act(page) {
      const { things, isInField, hasDialog } = await look(page);
      if (isInField && what < 0.4) return fill(page, which, other < 0.7);
      if (what < 0.43 && things.length)
        return click(byFinger(page), one(things, which), other);
      if (what < 0.5) return tapAnywhere(page, which, other);
      if (what < 0.72 && !hasDialog) return write(byFinger(page), ...written);
      if (what < 0.8) {
        const isWriting = await page.evaluate(() => window.__hands.isInText());
        const key = one(isWriting ? ON_SCREEN : BESIDE, which);
        await page.keyboard.press(key);
        return `press ${key}`;
      }
      if (what < 0.86 && !hasDialog) return mark(page, written[0], end);
      if (what < 0.93) return scroll(page, which, one(FAR, other));
      if (what < 0.97) {
        const { width, height } = page.viewportSize();
        await page.setViewportSize({ width: height, height: width });
        return 'turn it';
      }
      await loadAgain(page, () => page.reload());
      return 'load the page again';
    },
  };
}

/** Taps on what happens to be there, such as the space between two buttons: Safari looks for one that is meant. */
async function tapAnywhere(page, across, down) {
  const { width, height } = page.viewportSize();
  const [x, y] = [across * width, down * height].map(Math.floor);
  await page.touchscreen.tap(x, y);
  return `tap at ${x}, ${y}`;
}

/** Marks the text between two places, as the handles at its ends do: the page only hears of what is marked then. */
async function mark(page, from, to) {
  // Looking for one place may scroll the other one away.
  for (const place of [from, to]) await page.evaluate(locate, place);
  const points = [];
  for (const place of [from, to])
    points.push(await page.evaluate(locate, place));
  const marked = points.every(Boolean)
    ? await page.evaluate(([a, z]) => {
        const at = ({ x, y }) => document.caretRangeFromPoint(x, y);
        const [start, end] = [at(a), at(z)];
        const isInText = (range) =>
          range?.startContainer.parentElement?.closest('.ProseMirror');
        if (!isInText(start) || !isInText(end)) return undefined;
        const marked = getSelection();
        marked.setBaseAndExtent(
          start.startContainer,
          start.startOffset,
          end.startContainer,
          end.startOffset
        );
        return marked.toString();
      }, points)
    : undefined;
  return marked === undefined
    ? 'there is nothing to mark'
    : `mark ${JSON.stringify(marked.slice(0, 40))}`;
}

/** Scrolls something in sight, as a swipe does. */
async function scroll(page, part, by) {
  const thing = one(await page.evaluate(findScrollers), part);
  if (!thing) return 'nothing scrolls';
  await page.evaluate(swipe, [thing, by]);
  return `scroll ${thing.name} by ${by}`;
}
/** Runs in the page. */
function swipe([{ x, y, isSideways }, by]) {
  const [place, overflow] = isSideways
    ? ['scrollLeft', 'overflowX']
    : ['scrollTop', 'overflowY'];
  for (
    let one = document.elementFromPoint(x, y);
    one;
    one = one.parentElement
  ) {
    const was = one[place];
    if (/auto|scroll/.test(getComputedStyle(one)[overflow])) one[place] += by;
    // What is at its end leaves the swipe to what is around it.
    if (one[place] !== was) return;
  }
}

/** What a real one tells a page, which Playwright's doesn't. Runs in the page before its own program. */
function introduce({ platform }) {
  const say = (name, value) =>
    Object.defineProperty(Navigator.prototype, name, {
      configurable: true,
      get: () => value,
    });
  say('platform', platform);
  say('maxTouchPoints', 5);
}

function device(model, system) {
  const { viewport, screen, deviceScaleFactor } = devices[model];
  const upright = [viewport.width, viewport.height];
  return {
    sizes: [upright, upright, upright.toReversed()],
    step: touch,
    /** How the browser opens a window as on this device. */
    options: {
      ...{ screen, deviceScaleFactor, isMobile: true, hasTouch: true },
      userAgent: system.userAgent,
    },
    async prepare(context) {
      await context.addInitScript(introduce, system);
      await context.addInitScript(keyboard);
    },
  };
}
export const DEVICES = {
  iphone: device('iPhone 16', SYSTEMS.iphone),
  ipad: device('iPad Pro 11', SYSTEMS.ipad),
};
