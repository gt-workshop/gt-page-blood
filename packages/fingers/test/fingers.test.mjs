// The same fingers touch a page in Chrome and our own glass, and the same has to come of them: what the page hears, which
// gestures Chrome makes of them, how far the page scrolls and how fast it slides on. Chance moves them.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Chance } from '../../../tools/bloodjs/test/chance.mts';
import { seedsOr } from '../../../tools/bloodjs/test/seeds.mts';
import { Ours } from './ours.mjs';
import { Theirs } from './theirs.mjs';
import { nextPlace, round } from './touching.mjs';

const SCENES = seedsOr(1, 12);
const ROUNDS = 12;
/**
 * What one finger lets slide at least so fast, in points in a second, goes on until the next finger comes, on a busy
 * computer too. After several fingers, chance decides in Chrome whether anything slides at all: see `differences`.
 */
const FAST = 2300;

/** The time of the system, in milliseconds, which never goes back. */
let now = 10_000;
let theirs;
before(async () => (theirs = await Theirs.start()));
after(() => theirs?.close());

/** Plays a few rounds on both sides, and gives the fingers of each and what came of them. */
async function play(seed) {
  const chance = new Chance(seed);
  const ours = new Ours();
  const rounds = [];
  await theirs.tell(async () => {
    let place;
    for (let n = 0; n < ROUNDS; n++) {
      place = nextPlace(chance, place);
      const events = round(chance, place);
      const own = ours.play(events, now);
      const chrome = await theirs.play(events, now, own.stops);
      rounds.push([events, own, chrome]);
      now += events.at(-1)[4];
      const isAlone = events.every(([, id]) => id === 0);
      if (isAlone && Math.hypot(...(own.speed ?? [0])) > FAST)
        now += chance.pick([4, 20, 45, 200]);
      else if (own.did.includes('GestureTap'))
        now += chance.pick([100, 300, 500]);
      else await stop(ours, place);
    }
    await stop(ours, place);
    return rounds.map(([, , chrome]) => chrome);
  });
  return rounds;
}
/** A finger stops what may still slide, and nobody compares it, because how long that takes depends on the computer. */
async function stop(ours, [x, y]) {
  const events = [
    ['down', 0, x, y, 500],
    ['up', 0, x, y, 550],
  ];
  ours.play(events, now);
  await theirs.playAside(events, now);
  now += 1000;
}

/** The first round of a seed that is different: what differs, and the fingers. */
async function firstDifference(seed) {
  const rounds = await play(seed);
  for (const n of rounds.keys()) {
    // What came before can be the reason.
    const events = rounds.slice(Math.max(0, n - 1), n + 1).map(([e]) => e);
    const found = differences(events, ...rounds[n].slice(1));
    if (found.length) return [...found, JSON.stringify(events)].join('\n');
  }
}

test('Chrome makes the same of fingers', async (t) => {
  for (const seed of SCENES)
    await t.test(`SEED=${seed}`, async () => {
      // Chrome reads two clocks for the time of each event (`GetEventTimeTicks` in its `input_handler.cc`), and now and then
      // a busy computer does something else in between. What really differs does so again.
      const found =
        (await firstDifference(seed)) && (await firstDifference(seed));
      assert.ok(!found, found);
    });
});

test('what slides comes to rest at the same place', async () => {
  for (const [right, down] of [
    [0, -5],
    [0, 24],
    [-30, -50],
  ]) {
    const events = [['down', 0, 300, 300, 0]];
    for (let n = 1; n < 7; n++)
      events.push(['move', 0, 300 + n * right, 300 + n * down, n * 10]);
    events.push(['up', 0, 300 + 6 * right, 300 + 6 * down, 62]);
    const hand = new Ours();
    const ours = hand.play(events, now);
    hand.rest(ours, now + 62);
    assert.ok(ours.speed, 'The finger has to be fast enough');
    const slid = await theirs.slid(await theirs.play(events, now, ours.stops));
    for (const way of [0, 1]) {
      // How much of the end gets lost depends on when Chrome makes its pictures.
      const room = 3 + Math.abs(slid[way]) / 50;
      const isSame = Math.abs(ours.slid[way] - slid[way]) < room;
      assert.ok(isSame, `${right} ${down}: ${ours.slid}, in Chrome ${slid}`);
    }
    now += 5000;
  }
});

/** Gestures of which Chrome says that it has made them, and not only changed the page. */
const COMPARED = /^Gesture(TapDown|Tap|TapCancel|ScrollBegin|FlingStart)$/;
/**
 * No Mac has a touch screen, and there Chrome lets a finger tap that stops something, and slide back what slowed down. And
 * without a least width for a finger, a tap is where that leaves.
 */
const isMac = process.platform === 'darwin';

/** What is different in the last of some rounds. */
function differences(rounds, ours, theirs) {
  const events = rounds.at(-1);
  const found = [];
  const compare = (what, a, b, isSame) => {
    if (!isSame) found.push(`${what}: ${a}, in Chrome ${b}`);
  };
  const same = (what, a, b) =>
    compare(what, a.join(', '), b.join(', '), a.join() === b.join());
  const isStill = !ours.did.includes('GestureTapDown');
  // In Chrome, a finger at rest is a tiny bit faster than that, because of how it rounds numbers, and sometimes the other way.
  // So chance decides whether one of several fingers goes against another one, which makes Chrome forget how fast they were,
  // and whether the next slide gets the speed of this one too.
  const isVague = (isMac && !ours.speed) || rounds.flat().some(([, id]) => id);
  const rests = !ours.speed && Math.hypot(...(theirs.speed ?? [])) < 1;
  const isLeftOut = (line) =>
    (isMac && isStill && /^(click|GestureTap)/.test(line)) ||
    ((isVague || rests) && line === 'GestureFlingStart');
  const heard = theirs.heard.filter((line) => !isLeftOut(line));
  const told = (line) =>
    isMac ? line.replace(/^click \S+ \S+/, 'click') : line;
  for (const name of ['0', '1', '2', 'click']) {
    // What several fingers do at about the same time can come in another order.
    const about = (line) => line.split(' ').slice(0, 2).includes(name);
    const [own, chrome] = [ours.heard, heard].map((all) =>
      all.filter(about).map(told)
    );
    same('The page hears', own, chrome);
  }
  // Chrome makes these too when what is below the fingers doesn't let them scroll, and only keeps them for itself.
  const scrolls = heard.some((line) => line.startsWith('gone'));
  const counts = (name) =>
    COMPARED.test(name) &&
    !isLeftOut(name) &&
    (scrolls || !/Begin|Fling/.test(name));
  same('Gestures', ours.did.filter(counts), theirs.did.filter(counts));
  // Two fingers that go apart also make the page larger in Chrome. That it may not be larger here changes how far it scrolls.
  const isSpread = theirs.did.includes('GesturePinchBegin');
  for (const way of [0, 1]) {
    const far = Math.abs(ours.moved[way] - theirs.moved[way]);
    compare('Scrolled', ours.moved, theirs.moved, far <= 1 || isSpread);
    if (!scrolls || isVague) continue;
    const [fast, there] = [ours.speed?.[way] ?? 0, theirs.speed?.[way] ?? 0];
    // Chrome counts the time in whole microseconds.
    const isSame = Math.abs(fast - there) <= 1 + fastest(events) / 1000;
    compare('Slides', ours.speed, theirs.speed, isSame);
  }
  return found;
}
/** How fast a finger was at most from one place to the next, in points in a second. */
function fastest(events) {
  const last = [];
  let most = 0;
  for (const [, id, ...now] of events) {
    const [x, y, at] = last[id] ?? now;
    const time = Math.max(now[2] - at, 1) / 1000;
    most = Math.max(most, Math.hypot(now[0] - x, now[1] - y) / time);
    last[id] = now;
  }
  return most;
}
