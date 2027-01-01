// Runs in the page before everything else there.

/** The time stands still until a test moves it, so that both versions see the same one. */
let time = 1_800_000_000_000;
Date.now = () => time;
delete globalThis.Temporal;
export function pass(ms) {
  time += ms;
}

/**
 * All that is shown counts as in sight, so that every component gets its controls at once. The original draws them one
 * after the other, and on a slow machine the page is painted in between. So it would depend on the machine what comes into
 * sight for a moment.
 */
globalThis.IntersectionObserver = class extends IntersectionObserver {
  constructor(answer) {
    super(answer, { rootMargin: '99999px', scrollMargin: '99999px' });
  }
};

/** Nothing is graded, because the marks in the text aren't what is compared. */
globalThis.Worker = class {
  addEventListener() {}
  postMessage() {}
  terminate() {}
};
/** Links say where they lead, and nothing opens. */
export const opened = [];
globalThis.open = (address) => void opened.push(String(address));
