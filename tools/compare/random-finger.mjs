// What somebody does by chance on a phone or a tablet, in scenes as those of ./random.mjs: they tap, press long, move the
// handles of what is marked, swipe, pinch, turn the device, and write on its screen or on keys that they have plugged in.
import { DEVICES } from './devices.mjs';
import {
  clickOne,
  COMPOSED,
  CONTROLS,
  IN_FRONT,
  KEYS,
  locate,
  PASTED,
  randomScene,
  shown,
  TYPED,
  where,
} from './random.mjs';

/** The keys on a screen that don't write, as `[how likely, name, how often at most]`. */
const ON_SCREEN = [
  [5, 'Backspace', 6],
  [3, 'Enter', 2],
];
/** What a keyboard shows when it corrects somebody. */
const CORRECTED = [
  ['t', 'te', 'teh', 'the'],
  ['r', 're', 'rea', 'really'],
];

/** Everything in sight that can be scrolled: a point in it, and whether that goes sideways. Runs in the page. */
function findScrollers() {
  const found = [];
  for (const element of document.querySelectorAll('*')) {
    const { overflowX, overflowY } = getComputedStyle(element);
    const canMove = /auto|scroll/;
    const isTall =
      canMove.test(overflowY) &&
      element.scrollHeight > element.clientHeight + 1;
    const isWide =
      canMove.test(overflowX) && element.scrollWidth > element.clientWidth + 1;
    if (!isTall && !isWide) continue;
    const box = element.getBoundingClientRect();
    const x = (Math.max(0, box.left) + Math.min(innerWidth, box.right)) / 2;
    const y = (Math.max(0, box.top) + Math.min(innerHeight, box.bottom)) / 2;
    if (!element.contains(document.elementFromPoint(x, y))) continue;
    const name = element.ariaLabel || element.className || element.localName;
    found.push({ x, y, name: String(name).split(' ')[0], isSideways: !isTall });
  }
  return found;
}

/** Something that somebody does with a finger, as `{ name, act }`. What `act` gives is added to the name. */
function touch(dice) {
  const time = dice.one([0, 50, 300, 1000, 1000, 1000]);
  const spot = [dice.roll(), dice.roll()];
  const other = [dice.isLucky(0.6) ? spot[0] : dice.roll(), dice.roll()];
  const part = dice.roll();
  const far = dice.one([-700, -250, -60, 60, 250, 250, 700, 2000]);
  const at = ({ page }, place) => page.evaluate(locate, place);
  /** Does something at a place in the text, if there is any. */
  const there = (act) => async (person) => {
    const point = await at(person, spot);
    return point ? act(person, point) : 'there is none';
  };
  const key = ([, keys, most]) => {
    const times = dice.upTo(most);
    return {
      name: `press ${keys}${times > 1 ? ` ${times} times` : ''}`,
      act: ({ press }) => press(keys, { times, time }),
    };
  };
  return dice.weighted([
    [
      9,
      () => {
        const text = dice.one(TYPED);
        return {
          name: `type ${shown(text)}`,
          act: ({ type }) => type(text, { time }),
        };
      },
    ],
    [8, () => key(dice.weighted(ON_SCREEN.map((one) => [one[0], one])))],
    [3, () => key(dice.weighted(KEYS.map((one) => [one[0], one])))],
    [
      1,
      () => {
        const texts = dice.one([...COMPOSED, ...CORRECTED]);
        return {
          name: `write ${shown(texts.join(' → '))}`,
          act: ({ compose }) => compose(...texts),
        };
      },
    ],
    [
      10,
      () => {
        const times = dice.weighted([
          [8, 1],
          [3, 2],
          [1, 3],
        ]);
        const how = ['', 'twice ', 'three times '][times - 1];
        return {
          name: `tap ${how}at ${where(spot)}`,
          act: there(({ clickAt }, { x, y }) => clickAt(x, y, { times, time })),
        };
      },
    ],
    [
      5,
      () => {
        const moves = dice.isLucky(0.6);
        return {
          name: `press long at ${where(spot)}${moves ? ` and mark up to ${where(other)}` : ''}`,
          act: there(async (person, { x, y }) => {
            await person.clickAt(x, y, { button: 'right', time });
            const end = moves && (await at(person, other));
            if (!end) return undefined;
            // Looking for the end may have scrolled the page.
            const start = await at(person, spot);
            await person.mark(start, await at(person, other), { time });
          }),
        };
      },
    ],
    [
      5,
      () => ({
        name: `swipe ${Math.abs(far)} pixels ${far > 0 ? 'on' : 'back'}`,
        act: async ({ page, swipe }) => {
          const { width, height } = page.viewportSize();
          const from = { x: width / 2, y: Math.round(height * 0.4) };
          await swipe(from, 0, far, { time });
        },
      }),
    ],
    [
      3,
      () => ({
        name: 'swipe',
        async act({ page, swipe }) {
          const all = await page.evaluate(findScrollers);
          const one = all[Math.floor(part * all.length)];
          if (!one) return 'nothing scrolls';
          const by = [far, 0];
          await swipe(one, ...(one.isSideways ? by : by.toReversed()), {
            time,
          });
          return `${one.name} by ${far}`;
        },
      }),
    ],
    [
      2,
      () => {
        const scale = dice.one([1, 1, 2, 2, 3]);
        return {
          name: `pinch until it’s ${scale === 1 ? 'as before' : `${scale} times larger`}`,
          act: there(({ pinch }, point) => pinch(point, scale, { time })),
        };
      },
    ],
    [
      2,
      () => ({
        name: 'turn it',
        act: ({ resize }) => resize(0, 0, { time }),
      }),
    ],
    [
      1,
      () => ({
        name: 'put the keyboard away',
        async act({ page, wait }) {
          await page.evaluate(() => document.activeElement?.blur());
          await wait(time);
        },
      }),
    ],
    [
      4,
      () => ({
        name: 'the toolbar',
        act: (person) =>
          clickOne(person, person.find('toolbar').getByRole('button'), part, {
            time,
          }),
      }),
    ],
    [
      8,
      () => {
        const isInFront = dice.isLucky(0.8);
        return {
          name: 'anything',
          async act(person) {
            const { page } = person;
            const open = page.locator(IN_FRONT).last();
            const from = isInFront && (await open.count()) ? open : page;
            return clickOne(person, from.locator(CONTROLS), part, { time });
          },
        };
      },
    ],
    [
      2,
      () => ({
        name: 'a note',
        act: (person) =>
          clickOne(
            person,
            person.find('region', 'Suggestions').getByRole('article'),
            part,
            { time }
          ),
      }),
    ],
    [
      3,
      () => {
        const content = dice.isLucky(0.3) ? undefined : dice.one(PASTED);
        const what = content ? shown(content.html ?? content) : 'what is there';
        return {
          name: `paste ${what}`,
          act: ({ paste }) => paste(content, { time }),
        };
      },
    ],
    [
      1,
      () => ({
        name: 'undo everything',
        act: ({ press }) => press('Mod+z', { times: 12, time }),
      }),
    ],
    [1, () => ({ name: 'load the page again', act: ({ reload }) => reload() })],
    [1, () => ({ name: 'wait', act: ({ wait }) => wait(3000) })],
  ])();
}

/** The scene with this number on a device, by its name in ./devices.mjs. */
export const touchScene = (number, name) =>
  randomScene(number, { name, device: DEVICES[name], step: touch });
