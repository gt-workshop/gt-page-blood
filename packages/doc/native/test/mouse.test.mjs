// Clicks, selects and drags at random in the original's view, in Chrome, and plays the same once more with our rules, which
// are told what Chrome finds at each point. Everything has to be the same after every event.
import { test } from 'node:test';
import { keyHere, keyOf, press } from '../../../typing/test/keys.mjs';
import { Chance } from '../../test/random.mjs';
import { start } from '../../web/test/browsers.mjs';
import { bundle } from './build.mjs';
import { Mouse, randomGesture } from './mouse.mjs';
import { open, playAgain, sessionsOf } from './sessions.mjs';

const KEYS = [
  'Shift+ArrowRight',
  'Shift+ArrowDown',
  'ArrowLeft',
  'ArrowDown',
  'x',
  'Backspace',
  'Enter',
  'Shift+Alt+ArrowLeft',
];

/** What somebody did to a document, and what Chrome had before each event. */
async function record(browser, script, own, hasTables) {
  const c = new Chance(own);
  const { page, devtools } = await open(browser, script, own, c, hasTables);
  const mouse = await Mouse.in(page, devtools);
  const steps = [];
  const look = async (points) =>
    steps[
      steps.push(
        await page.evaluate((points) => globalThis.tests.look(points), points)
      ) - 1
    ];
  let time = 0;
  for (let i = 0; i < 12; i++) {
    if (c.is(0.35)) {
      const key = c.pick(KEYS);
      const step = await look();
      step.key = keyOf(keyHere(key));
      await press(page, devtools, step.key);
      continue;
    }
    if (c.is(0.15)) {
      const step = await look();
      step.set = await page.evaluate(
        (own) => globalThis.tests.select(own),
        c.below(2 ** 32)
      );
      continue;
    }
    const points = [];
    for (let n = 0; n < 3; n++)
      points.push(
        await page.evaluate(
          (own) => globalThis.tests.somewhere(...own),
          [c.below(2 ** 32), n === 0]
        )
      );
    // While Chrome selects by itself, it goes on beside the document, and nobody says what it finds there.
    let isOurs = true;
    for (const event of randomGesture(c, points)) {
      if (
        !isOurs &&
        !(await page.evaluate(
          (at) => globalThis.tests.isInside(...at),
          [event.x, event.y]
        ))
      ) {
        [event.x, event.y] = points[0];
      }
      const step = await look([[event.x, event.y], points[0]]);
      const now = {
        ...event,
        time: event.time + time,
        over: step.points[0].over,
      };
      step.mouse = {
        ...now,
        ...Object.fromEntries(event.held.map((name) => [name, true])),
      };
      await mouse.play(now);
      if (event.type === 'down')
        isOurs = await page.evaluate(() => globalThis.tests.isOurs());
    }
    time += 5000;
  }
  await look();
  await page.close();
  return steps;
}

for (const where of ['', ' in tables'])
  test(`the mouse at random${where}`, { timeout: 600_000 }, async () => {
    const [script, browser] = await Promise.all([
      bundle('person.mjs'),
      start('chrome'),
    ]);
    const sessions = await sessionsOf((own) =>
      record(browser, script, own, Boolean(where))
    );
    // Chrome also scrolls by itself while the mouse drags something near an edge of the window, and doesn't say when. That is
    // in one or two of 24 sessions, and a new mistake in far more.
    playAgain(sessions, sessions.length / 6);
  });
