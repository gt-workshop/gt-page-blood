// Fingers that chance moves over a page, and the page in Chrome that they touch.

/** Each strip of the page lets fingers scroll other ways. They lie side by side. */
export const STRIPS = ['auto', 'auto', 'none', 'pan-y', 'pan-x pan-y'];
export const SIZE = { width: 1000, height: 600 };
const STRIP = SIZE.width / STRIPS.length;
/** Whether what is below a place lets a finger scroll across and down, and whether it lets two. */
export function waysAt(x) {
  // Chrome looks at the closest whole point.
  const strip = Math.floor(Math.round(x) / STRIP);
  const action = STRIPS[Math.min(strip, STRIPS.length - 1)];
  const has = (name) => action === 'auto' || action.split(' ').includes(name);
  return [has('pan-x'), has('pan-y'), action === 'auto'];
}

const quarter = (n) => Math.round(n * 4) / 4;
/** A place that is a bit beside another one, and still in the page. */
const near = (chance, [x, y], room) => [
  quarter(between(x + (chance.next() * 2 - 1) * room, 0, SIZE.width - 1)),
  quarter(between(y + (chance.next() * 2 - 1) * room, 0, SIZE.height - 1)),
];
const between = (n, least, most) => Math.min(Math.max(n, least), most);

/**
 * What the fingers do until the last one has left, as `[change, id, x, y, at]` with the time since the first one came.
 * `from` is where it comes down. Each event is a hundredth of a millisecond later than it would be, and so nothing is exactly
 * as old as the 40, 80 or 100 ms that Chrome looks for, where its rounding would decide.
 */
export function round(chance, from) {
  const kind = chance.pick([tap, tap, swipe, swipe, swipe, several]);
  const events = [['down', 0, ...from, 0]];
  kind(chance, from, events);
  return events.map(([change, id, x, y, at], n) => [
    ...[change, id, x, y],
    at + n / 100,
  ]);
}

/** A finger that comes and goes, and sometimes moves too far for a tap. */
function tap(chance, from, events) {
  let at = 0;
  let to = from;
  for (const _ of chance.some(4, () => 0)) {
    at += 5 + chance.below(60);
    to = near(chance, from, chance.pick([4, 11, 17]));
    events.push(['move', 0, ...to, at]);
  }
  events.push(['up', 0, ...to, at + 5 + chance.below(200)]);
}

/** How long a finger waits after its last move. Later than after 80 ms it was at rest. */
const WAITS = [1, 5, 12, 30, 90];
const SPEEDS = [1, 3, 8, 20, 45];

/** A finger that goes one way, more or less, and now and then stops for a moment. */
function swipe(chance, from, events) {
  const turn = chance.next() * 4;
  const angle = ((chance.is(0.6) ? Math.round(turn) : turn) * Math.PI) / 2;
  const speed = chance.pick(SPEEDS) * (0.5 + chance.next());
  const shake = chance.pick([0, 1, 4]);
  const every = 4 + chance.below(14);
  let at = 0;
  let [x, y] = from;
  for (let n = 2 + chance.below(14); n; n--) {
    at += chance.is(0.04) ? 40 + chance.below(80) : every;
    x += Math.cos(angle) * speed;
    y += Math.sin(angle) * speed;
    [x, y] = near(chance, [x, y], shake);
    events.push(['move', 0, x, y, at]);
  }
  events.push(['up', 0, x, y, at + chance.pick(WAITS)]);
}

/**
 * Two or three fingers. DevTools always names the one first that moves, while the first one stays the first in a system, and
 * that one decides whether they go straight. So the others come when that is clear, or all are on the line on which they go.
 */
function several(chance, from, events) {
  const isLate = chance.is(0.5);
  const way = chance.pick([
    [1, 0],
    [0, 1],
  ]);
  const count = chance.pick([2, 2, 3]);
  const places = [from];
  const speeds = [];
  let at = 0;
  const move = (id, x, y) => {
    const to = near(chance, [x, y], 0);
    if (to.join() === places[id].join()) return;
    places[id] = to;
    events.push(['move', id, ...to, at]);
  };
  if (isLate) {
    // Away from the closest edge, and a bit aside.
    const [x, y] = from;
    const [across, down] = [chance.pick([0, 9, 45]), chance.pick([0, 9, 45])];
    for (const part of [0.2, 0.6, 1]) {
      at += 8;
      move(
        0,
        x + (x < SIZE.width / 2 ? 1 : -1) * (across || 40) * part,
        y + (y < SIZE.height / 2 ? 1 : -1) * (across > 40 ? down : 45) * part
      );
    }
  }
  while (places.length < count) {
    const apart = chance.pick([60, 160, 330]) * chance.pick([1, -1]);
    const [x, y] = places[0];
    at += chance.below(9);
    const [across, down] = [x + way[0] * apart, y + way[1] * apart];
    places.push(inStrip(near(chance, [across, down], 0)));
    events.push(['down', places.length - 1, ...places.at(-1), at]);
  }
  const speed = chance.pick(SPEEDS) * chance.pick([1, -1]);
  for (const _ of places)
    speeds.push(speed * (0.5 + chance.next()) * chance.pick([1, 1, 1, -1]));
  const isThere = places.map(() => true);
  const leave = (id) => {
    if (!isThere[id] || isThere.filter(Boolean).length === 1) return;
    isThere[id] = false;
    events.push(['up', id, ...places[id], at]);
  };
  for (let n = 2 + chance.below(12); n; n--) {
    at += 4 + chance.below(10);
    for (const [id, [x, y]] of places.entries()) {
      if (!isThere[id] || chance.is(0.2)) continue;
      move(id, x + way[0] * speeds[id], y + way[1] * speeds[id]);
      // Two steps at the same time are one to what makes them even, which Chrome doesn't do here.
      at += 1 + chance.below(2);
    }
    if (chance.is(0.1)) leave(chance.below(count));
  }
  at += chance.pick(WAITS);
  for (const id of places.keys()) leave(id);
  const last = isThere.indexOf(true);
  events.push(['up', last, ...places[last], at + chance.pick([0, 3, 25, 90])]);
}

/** Where the first finger of the next round comes down: often where the last one was. */
export const nextPlace = (chance, last) =>
  inStrip(
    last && chance.is(0.6)
      ? near(chance, last, chance.pick([0, 12, 25]))
      : near(chance, [SIZE.width / 2, SIZE.height / 2], SIZE.width / 2)
  );
/** Not less than a point from the next strip, because Chrome can take that one there. */
const inStrip = ([x, y]) => [
  Math.abs(x - Math.round(x / STRIP) * STRIP) < 1 ? x + 2 : x,
  y,
];

/** How far the page reaches from where it is at first, every way. */
const FAR = 200_000;
/** What the page shows, and what it writes down. */
export const PAGE = `<!doctype html>
<meta name=viewport content="width=device-width, minimum-scale=1, maximum-scale=1, user-scalable=no">
<style>
  body { margin: 0; width: ${FAR * 2}px; height: ${FAR * 2}px }
  nav { position: fixed; inset: 0; display: flex }
  p { flex: 1; margin: 0 }
</style>
<nav>${STRIPS.map((s) => `<p style="touch-action: ${s}"></p>`).join('')}</nav>
<script>
let log = [];
const say = (...words) => log.push(words.join(' '));
for (const type of ['down', 'move', 'up', 'cancel'])
  addEventListener('pointer' + type, (event) => {
    if (type === 'cancel') return say('gone', event.pointerId);
    // Chrome can make one event of several moves.
    const all = type === 'move' ? event.getCoalescedEvents() : [event];
    for (const { pointerId, clientX, clientY } of all)
      say(type, pointerId, clientX, clientY);
  }, { capture: true, passive: true });
addEventListener('click', ({ clientX, clientY, detail }) =>
  say('click', clientX, clientY, detail));

/** From now on comes something else, which tracing sees too. */
function mark(name) {
  performance.mark(name);
  log = [];
}
const frame = () => new Promise(requestAnimationFrame);
let scrolls = false;
addEventListener('scroll', () => (scrolls = true));
addEventListener('scrollend', () => (scrolls = false));
/** How far it is scrolled, after a frame or once nothing scrolls it any more. */
async function look(until) {
  for (let last, same = 0; ; ) {
    await frame();
    const now = [scrollX, scrollY];
    same = now.join() === last?.join() ? same + 1 : 0;
    if (until === 'rest' ? !scrolls && same > 3 : last) return now;
    last = now;
  }
}
/** What the page has heard in this round. Chrome gives each finger another number, and we count them. */
async function heardNow() {
  await frame();
  await frame();
  const ids = [];
  return log.map((line) => {
    const [name, id, ...rest] = line.split(' ');
    if (name === 'click') return line;
    if (name === 'down') ids.push(id);
    return [name, ids.indexOf(id), ...rest].join(' ');
  });
}
scrollTo(${FAR}, ${FAR});
</script>`;
