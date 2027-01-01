// Fingers on the page in Chrome. DevTools says when each of them did something, so it doesn't matter when Chrome hears of it.

/** A Mac has no touch screen. These let its Chrome scroll and slide as on the systems of the app that can have one. */
export const AS_ELSEWHERE = [
  '--disable-features=ResamplingScrollEvents,ApplyScrollRailingInRenderer',
  '--enable-features=ExperimentalFlingAnimation',
];

const TYPES = { down: 'touchStart', move: 'touchMove', up: 'touchEnd' };

/** The fingers on one page. */
export class Fingers {
  /** What time it is for them. It never goes back, or Chrome would leave out what they do. */
  #now = Date.now();
  #down = new Set();
  #devtools;
  constructor(devtools) {
    this.#devtools = devtools;
  }

  /** Says whether the page is on a touch screen. */
  listen = (hasTouch) =>
    this.#devtools.send('Emulation.setTouchEmulationEnabled', {
      enabled: Boolean(hasTouch),
    });

  /** Does such a step at a place in the window. */
  async play({ what, finger, ms }, x, y) {
    if (what === 'hold') return this.#hold(ms, x, y);
    this.#now += ms;
    if (what === 'down') this.#down.add(finger);
    if (what === 'up') this.#down.delete(finger);
    await this.#send(TYPES[what], [{ id: finger, x, y }]);
  }
  /** How far their time is ahead of Chrome's, which decides how far something has slid. A finger doesn't wait for its own. */
  ahead = () => Math.max(0, this.#now - Date.now());
  /** Takes away those that are still there. */
  async leave() {
    if (this.#down.size > 0) await this.#send('touchCancel', []);
    this.#down.clear();
  }

  /** Only for a finger that Chrome moves itself does it look at the time that passes. */
  async #hold(duration, x, y) {
    await new Promise((done) => setTimeout(done, this.#now + 600 - Date.now()));
    await this.#devtools.send('Input.synthesizeTapGesture', {
      ...{ x, y, duration, gestureSourceType: 'touch' },
    });
    this.#now = Date.now();
  }
  #send = (type, touchPoints) =>
    this.#devtools.send('Input.dispatchTouchEvent', {
      ...{ type, touchPoints, timestamp: this.#now / 1000 },
    });
}
