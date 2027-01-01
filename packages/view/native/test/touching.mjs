// Fingers on the page in Chrome. DevTools says when each of them did something, so it doesn't matter when Chrome hears of it.

/** A Mac has no touch screen. These let its Chrome scroll and slide as on the systems of the app that can have one. */
export const AS_ELSEWHERE = [
  '--disable-features=ResamplingScrollEvents,ApplyScrollRailingInRenderer',
  '--enable-features=ExperimentalFlingAnimation',
];

const TYPES = { down: 'touchStart', move: 'touchMove', up: 'touchEnd' };
/** What time it is for the fingers. It never goes back, or Chrome would leave out what they do. */
let now = Date.now();

/** Says whether the page is on a touch screen. No finger of somebody before is there any more. */
export const listen = (devtools, hasTouch) =>
  devtools.send('Emulation.setTouchEmulationEnabled', {
    enabled: Boolean(hasTouch),
  });

/** Does such a step at a place in the window. */
export async function touch(devtools, { what, finger, ms }, x, y) {
  if (what === 'hold') return hold(devtools, ms, x, y);
  now += ms;
  await devtools.send('Input.dispatchTouchEvent', {
    type: TYPES[what],
    touchPoints: [{ id: finger, x, y }],
    timestamp: now / 1000,
  });
}
/** Only for a finger that Chrome moves itself does it look at the time that passes. */
async function hold(devtools, duration, x, y) {
  await new Promise((done) => setTimeout(done, now + 600 - Date.now()));
  await devtools.send('Input.synthesizeTapGesture', {
    ...{ x, y, duration, gestureSourceType: 'touch' },
  });
  now = Date.now();
}
