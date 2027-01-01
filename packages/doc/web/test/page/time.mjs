// Time in a page that only goes on when a test says so. Both views see the same one then, and nobody has to wait.

const wait = globalThis.setTimeout.bind(globalThis);
let now = 1_800_000_000_000;
let count = 0;
const timers = new Map();

Date.now = () => now;
// Newer browsers have a second clock.
delete globalThis.Temporal;
globalThis.setTimeout = (act, ms = 0) => {
  timers.set(++count, { at: now + ms, act });
  return count;
};
globalThis.clearTimeout = (id) => timers.delete(id);

/** Lets the browser do what it has put off, such as telling that something else is selected. */
const turn = () => new Promise((done) => wait(() => wait(done)));
const nextUntil = (end) =>
  [...timers]
    .filter(([, { at }]) => at <= end)
    .sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];

/** Lets time pass, with all that happens in it. */
export async function pass(ms) {
  const end = now + ms;
  await turn();
  for (let next = nextUntil(end); next; next = nextUntil(end)) {
    timers.delete(next[0]);
    now = Math.max(now, next[1].at);
    next[1].act();
    await turn();
  }
  now = end;
}
