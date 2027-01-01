// Runs in the page before everything else there.

/** The time stands still until a test moves it, so that both versions see the same one. */
let time = 1_800_000_000_000;
Date.now = () => time;
delete globalThis.Temporal;
export function pass(ms) {
  time += ms;
}

/** Nothing is graded, because the marks in the text aren't what is compared. */
globalThis.Worker = class {
  addEventListener() {}
  postMessage() {}
  terminate() {}
};
/** Links say where they lead, and nothing opens. */
export const opened = [];
globalThis.open = (address) => void opened.push(String(address));
