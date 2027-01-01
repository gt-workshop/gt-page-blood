// What a person does with a finger where a scene has a mouse. A finger can't hover, and a long press stands for the second
// button. On a small screen much is out of sight at first, so the person gets at it the way one has to there.
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** For how long a finger stays down in a long press. The browser measures that by a clock of its own, in milliseconds. */
const LONG = 700;
/** The time between the taps of a double tap, by the same clock. */
const TWICE = 60;
/** How far a finger has to go before the browser takes it for a swipe, in pixels. That part doesn't scroll. */
const SLOP = 15;
/** After this long without a move, the browser knows that the finger has stopped, by its own clock in milliseconds. */
const REST = 60;

/** Marks the text between two points, as the handles at its ends do: the page only hears of what is marked then. */
function mark([from, to]) {
  const [a, z] = [from, to].map(({ x, y }) =>
    document.caretPositionFromPoint(x, y)
  );
  if (a && z)
    getSelection().setBaseAndExtent(
      a.offsetNode,
      a.offset,
      z.offsetNode,
      z.offset
    );
}

/** Whether the library lies over a point, or what darkens the page beside it. Runs in the page. */
const isBelowLibrary = ({ x, y }) =>
  Boolean(document.elementFromPoint(x, y)?.closest('.scrim, .library')) &&
  Boolean(document.querySelector('.scrim')?.checkVisibility());

/** Where a document is held when a finger drags it. Elsewhere a swipe scrolls the list. Runs in the page. */
function grip({ x, y }) {
  const one = document
    .elementFromPoint(x, y)
    ?.closest('[data-file]')
    ?.querySelector('.document-grip');
  if (!one) return { x, y };
  const box = one.getBoundingClientRect();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * The steps of ./person.mjs that need a mouse, done with a finger. `place` and `word` say where something is, `after` lets
 * time pass, and `asFinger` keeps two taps from being a double tap.
 */
export function finger({
  steps,
  place,
  word,
  after,
  asFinger,
  page,
  devtools,
  time,
  pace,
}) {
  /** Where the finger is, as long as it's down. */
  let down;

  const send = (type, points) =>
    devtools.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(({ x, y }, id) => ({ x, y, id })),
    });

  const isThere = async (target) => (await steps.find(...target).count()) > 0;

  /** Opens what an element is in, if that's closed: the library or the notes. */
  async function open(target) {
    if (target[0] === 'frame' || (await isThere(target))) return;
    for (const door of ['Toggle library', 'Toggle writing suggestions']) {
      const button = ['button', door];
      if (!(await isThere(button))) continue;
      await closeLibrary();
      await steps.tap(...button);
      if (await isThere(target)) return;
      if (door !== 'Toggle library') await steps.tap(...button);
    }
    await closeLibrary();
  }
  /** Closes the library with a tap beside it. */
  async function closeLibrary() {
    const { width, height } = page.viewportSize();
    const beside = { x: width - 8, y: height / 2 };
    if (await page.evaluate(isBelowLibrary, beside)) await steps.touch(beside);
  }
  /** A place that nothing covers: [role, name, options], { text } or { x, y }. */
  async function reach(target) {
    if (Array.isArray(target)) await open(target);
    const isInLibrary =
      Array.isArray(target) &&
      (await steps
        .find(...target)
        .first()
        .evaluate((element) => Boolean(element.closest('.library')))
        .catch(() => false));
    const at = await place(target);
    if (isInLibrary || !(await page.evaluate(isBelowLibrary, at))) return at;
    await closeLibrary();
    return place(target);
  }

  const longPress = ({ x, y }) =>
    asFinger(() =>
      devtools.send('Input.synthesizeTapGesture', {
        x,
        y,
        duration: LONG,
        gestureSourceType: 'touch',
      })
    );

  async function press(at, { times = 1, button } = {}) {
    if (button === 'right') return longPress(at);
    await asFinger(async () => {
      for (let i = 0; i < times; i++) {
        if (i) await sleep(TWICE);
        await send('touchStart', [at]);
        await send('touchEnd', []);
      }
    });
  }

  /**
   * Moves the page below a finger. Between two quick moves the browser would guess where the finger is when it draws the next
   * frame, and it lets the page glide on if the finger hasn't stopped. So this is one move, and after a rest another one of
   * a quarter of a pixel.
   */
  async function swipe({ x, y }, by) {
    const way = Math.sign(by);
    const end = y - by - way * SLOP;
    await send('touchStart', [{ x, y }]);
    await send('touchMove', [{ x, y: end + way * 0.25 }]);
    await sleep(REST);
    await send('touchMove', [{ x, y: end }]);
    await send('touchEnd', []);
  }

  async function moveTo(end) {
    const from = down;
    for (let part = 0.25; part <= 1; part += 0.25) {
      down = {
        x: from.x + (end.x - from.x) * part,
        y: from.y + (end.y - from.y) * part,
      };
      await send('touchMove', [down]);
      await time.pass(pace);
    }
  }

  return {
    async click(role, name, options = {}) {
      const at = await reach([role, name, options]);
      await press(at, options);
      await after(options);
    },
    async clickText(text, options = {}) {
      await press(await reach({ text, ...options }), options);
      await after(options);
    },
    async clickAt(x, y, options = {}) {
      await press({ x, y }, options);
      await after(options);
    },
    async write(role, name, text, options = {}) {
      await press(await reach([role, name, options]));
      await steps.press('Mod+a', { time: 0 });
      await steps.type(text, options);
    },

    hover: (_role, _name, options) => after(options),
    hoverText: (_text, options) => after(options),

    /** A long press marks a word, and the handles at its ends do the rest. */
    async select(from, to = from, options = {}) {
      await longPress(await reach({ text: from, ...options }));
      const start = await word(from, { ...options, side: 'start' });
      const end = await word(to, { ...options, side: 'end' });
      await page.evaluate(mark, [start, end]);
      await after(options);
    },

    async drag(from, to, { over = [], drop = true, ...options } = {}) {
      down = await page.evaluate(grip, await reach(from));
      await send('touchStart', [down]);
      for (const target of [...over, to]) await moveTo(await place(target));
      if (drop) await steps.drop({ time: 0 });
      await after(options);
    },
    async move(x, y, options) {
      if (down) await moveTo({ x, y });
      await after(options);
    },
    async drop(options) {
      down = undefined;
      await send('touchEnd', []);
      await after(options);
    },

    /** Swipes as often as it takes. */
    async scroll(target, by, options = {}) {
      const at = await reach(target);
      const { height } = page.viewportSize();
      const most = Math.round(height / 3);
      for (let left = Math.abs(by); left > 0; left -= most)
        await asFinger(() => swipe(at, Math.sign(by) * Math.min(left, most)));
      await after(options);
    },

    /** Turns the device. */
    async resize(_width, _height, options) {
      const { width, height } = page.viewportSize();
      await page.setViewportSize({ width: height, height: width });
      await after(options);
    },
  };
}
