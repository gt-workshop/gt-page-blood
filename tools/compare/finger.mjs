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
/** On a Mac, a page that goes past its end bounces for half a second, by a clock of the browser's own. Waits until that is over. */
export const bounce = () => sleep(process.platform === 'darwin' ? 600 : 0);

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

/** What is in sight of the page, and how large it is there. Runs in the page. */
const view = () => {
  const { scale, offsetLeft: x, offsetTop: y, width, height } = visualViewport;
  return { scale, x, y, width, height };
};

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
  /** What is in sight, after two fingers have made the page larger. */
  let zoomed;

  /** Where a point of the page is on the screen. The browser adds the scale itself. */
  const onScreen = ({ x, y }) =>
    zoomed ? { x: x - zoomed.x, y: y - zoomed.y } : { x, y };
  const send = (type, points) =>
    devtools.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map((point, id) => ({ ...onScreen(point), id })),
    });

  const isThere = async (target) => (await steps.find(...target).count()) > 0;

  /** The buttons that open something in which an element can be: the library, the notes and the menu of the document. */
  const doors = () => [
    page.getByRole('button', { name: 'Toggle library', exact: true }),
    page.getByRole('button', {
      name: 'Toggle writing suggestions',
      exact: true,
    }),
    page.getByRole('banner').locator('.dropdown > button').first(),
  ];
  /** Opens what an element is in, if that's closed. */
  async function open(target) {
    if (target[0] === 'frame' || (await isThere(target))) return;
    for (const [i, door] of doors().entries()) {
      if (!(await door.count())) continue;
      const use = async () => {
        await asFinger(() => door.tap());
        await after();
      };
      await closeLibrary();
      await use();
      if (await isThere(target)) return;
      if (i) await use();
    }
    await closeLibrary();
  }
  /** Closes the library with a tap beside it. */
  async function closeLibrary() {
    const { width, height } = page.viewportSize();
    const beside = { x: width - 8, y: height / 2 };
    if (await page.evaluate(isBelowLibrary, beside)) await steps.touch(beside);
  }
  /** A place that nothing covers: [role, name, options], { text } or { x, y }. That one may be `in` something closed. */
  async function reach(target) {
    if (Array.isArray(target)) await open(target);
    if (target.in) {
      await open(target.in);
      return target;
    }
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

  /**
   * Moves two fingers apart over a point, until the page is this many times larger, or together until it's as before. From one
   * size to another it goes through that too, because otherwise the page doesn't always end up in the same place.
   */
  async function pinch(at, scale) {
    const now = await page.evaluate(view);
    if (now.scale > 1 && scale > 1) await pinch(at, 1);
    zoomed = scale > 1 ? undefined : now;
    await bringTogether(at, scale / (scale > 1 ? 1 : now.scale));
    zoomed = scale > 1 ? await page.evaluate(view) : undefined;
  }
  const bringTogether = (at, scaleFactor) =>
    asFinger(() =>
      devtools.send('Input.synthesizePinchGesture', {
        ...onScreen(at),
        scaleFactor,
        gestureSourceType: 'touch',
      })
    );
  /**
   * Comes before each touch. What has just come into sight has to be drawn first, because the browser may have left it out
   * until now. And the page gets small again if somebody wants to touch something that isn't in sight.
   */
  async function look({ x, y }) {
    await time.calm();
    if (!zoomed) return;
    zoomed = await page.evaluate(view);
    const { x: left, y: top, width, height } = zoomed;
    const isSeen = x > left && x < left + width && y > top && y < top + height;
    if (!isSeen) await pinch({ x: left + width / 2, y: top + height / 2 }, 1);
  }

  async function longPress(at) {
    await look(at);
    await asFinger(() =>
      devtools.send('Input.synthesizeTapGesture', {
        ...onScreen(at),
        duration: LONG,
        gestureSourceType: 'touch',
      })
    );
  }

  async function press(at, { times = 1, button } = {}) {
    if (button === 'right') return longPress(at);
    await look(at);
    await asFinger(async () => {
      for (let i = 0; i < times; i++) {
        if (i) await sleep(TWICE);
        await send('touchStart', [at]);
        await send('touchEnd', []);
      }
    });
  }

  /**
   * Moves what is below a finger, so that something else comes into sight: so many pixels further to the right or further
   * down, but not both. Between two quick moves the browser would guess where the finger is when it draws the next
   * frame, and it lets the page glide on if the finger hasn't stopped. So this is one move, and after a rest another one of
   * a quarter of a pixel.
   */
  async function swipe(from, right, down) {
    await look(from);
    const to = (by, less) => -by - Math.sign(by) * (SLOP - less);
    const at = (less) => ({
      x: from.x + to(right, less),
      y: from.y + to(down, less),
    });
    await asFinger(async () => {
      await send('touchStart', [from]);
      await send('touchMove', [at(0.25)]);
      await sleep(REST);
      await send('touchMove', [at(0)]);
      await send('touchEnd', []);
      await bounce();
    });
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
      // A phone has “Select all” in a menu of its own.
      const field = steps.find(role, name, options);
      await field.evaluate((element) => element.select());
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
      const at = await reach(from);
      await look(at);
      down = await page.evaluate(grip, at);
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
        await swipe(at, 0, Math.sign(by) * Math.min(left, most));
      await after(options);
    },
    async swipe(at, right, down, options) {
      await swipe(at, right, down);
      await after(options);
    },
    async pinch(at, scale, options) {
      await pinch(at, scale);
      await after(options);
    },
    /** Marks what is between two points with the handles that a marked text has. */
    async mark(from, to, options) {
      await page.evaluate(mark, [from, to]);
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
