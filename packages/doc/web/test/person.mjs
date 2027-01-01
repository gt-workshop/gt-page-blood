// A person who does the same in our view and in the original's, with real keys and a real mouse.

/** The part of two texts in which they differ, with a bit around it. */
function onlyOther(a, b) {
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < Math.min(a.length, b.length) - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  return [a, b].map((text) => `..${text.slice(Math.max(0, start - 80), text.length - end + 40)}..`);
}

/** Both views, each in a page of its own. */
export class Both {
  constructor(pages) {
    this.pages = pages;
    this.story = [];
  }
  static async open(browser, open, script, options) {
    const pages = await Promise.all(['ours', 'theirs'].map(() => open(browser, script)));
    const both = new Both(pages);
    await both.show(options);
    return both;
  }
  /** Shows a document in both. */
  async show(options) {
    const shown = await Promise.all(
      this.pages.map((page, i) =>
        page.evaluate(([kind, options]) => tests.start(kind, options), [i ? 'theirs' : 'ours', options])
      )
    );
    this.story.push(shown[1]);
    await this.compare('it was shown');
  }
  /** Does something in both, and compares what came out of it. */
  async do(name, act) {
    this.story.push(name);
    await Promise.all(this.pages.map(act));
    await this.compare(name);
  }
  async compare(after) {
    const [ours, theirs] = await Promise.all(this.pages.map((page) => page.evaluate(() => tests.look())));
    for (const what in theirs) if (ours[what] !== theirs[what]) throw new Error(this.tell(after, what, ours, theirs));
    this.last = theirs;
  }
  /** Says what is different, and what came before it. */
  tell(after, what, ours, theirs) {
    const [a, b] = onlyOther(ours[what], theirs[what]);
    const others = Object.keys(theirs).filter((name) => name !== what && ours[name] !== theirs[name]);
    return [
      `After ${after}, the ${what} differs${others.length ? ` (and ${others.join(', ')})` : ''}:`,
      ...[`  ours     ${a}`, `  original ${b}`, '  Before that'],
      ...Object.entries(this.last ?? {}).map(([name, value]) => `    ${name}: ${value}`),
      ...['  What was done', ...this.story.slice(-15).map((deed) => `    ${deed}`)],
    ].join('\n');
  }
  close() {
    return Promise.all(this.pages.map((page) => page.close()));
  }
}

const TYPED = ['a', 'b', 'x', ' ', '.', '1'];
const KEYS = [
  ...['Enter', 'Enter', 'Shift+Enter', 'Backspace', 'Backspace', 'Delete', 'Tab', 'Shift+Tab'],
  ...['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'],
  ...['Shift+ArrowLeft', 'Shift+ArrowRight', 'Shift+ArrowUp', 'Shift+ArrowDown'],
  ...['Alt+ArrowLeft', 'Alt+ArrowRight', 'Alt+ArrowUp', 'Alt+ArrowDown', 'Alt+Shift+ArrowLeft', 'Alt+Shift+ArrowRight'],
  ...['Meta+ArrowLeft', 'Meta+ArrowRight', 'Meta+ArrowUp', 'Meta+ArrowDown', 'Meta+Shift+ArrowRight'],
  ...['Alt+Backspace', 'Meta+Backspace', 'Alt+Delete', 'Shift+Backspace', 'Control+h', 'Control+d', 'Control+k'],
  ...['Meta+z', 'Meta+z', 'Meta+Shift+z', 'Meta+b', 'Meta+i', 'Meta+a', 'Escape'],
];

/** Something that a person could do next. */
export function randomDeed(c, box, kinds) {
  const kind = c.pick(kinds);
  const at = () => [box.left + c.next() * box.width, box.top + c.next() * Math.min(box.height, 700)];
  const wait = c.pick([5, 30, 60, 250, 700]);
  const after = (act) => async (page) => {
    await page.evaluate((ms) => tests.pass(ms), wait);
    await act(page);
  };
  if (kind === 'type') {
    const text = Array.from({ length: 1 + c.below(4) }, () => c.pick(TYPED)).join('');
    return [`typing "${text}"`, after((page) => page.keyboard.type(text))];
  }
  if (kind === 'key') {
    const key = c.pick(KEYS);
    return [`${key} (after ${wait} ms)`, after((page) => page.keyboard.press(key))];
  }
  const [x, y] = at();
  const where = `${x.toFixed(1)}, ${y.toFixed(1)}`;
  if (kind === 'click') {
    const clickCount = c.pick([1, 1, 1, 2, 3]);
    const held = c.pick([[], [], [], ['Shift'], ['Meta']]);
    return [
      `${clickCount} clicks at ${where} with ${held} (after ${wait} ms)`,
      after(async (page) => {
        for (const key of held) await page.keyboard.down(key);
        await page.mouse.click(x, y, { clickCount });
        for (const key of held) await page.keyboard.up(key);
      }),
    ];
  }
  const [endX, endY] = at();
  return [
    `dragging from ${where} to ${endX.toFixed(1)}, ${endY.toFixed(1)}`,
    after(async (page) => {
      await page.mouse.move(x, y);
      await page.mouse.down({ clickCount: 1 });
      await page.mouse.move((x + endX) / 2, (y + endY) / 2);
      await page.mouse.move(endX, endY);
      await page.mouse.up({ clickCount: 1 });
    }),
  ];
}
