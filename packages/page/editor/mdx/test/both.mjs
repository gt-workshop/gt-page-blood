// Somebody who does the same in both versions of GT Page, with a real mouse and real keys.
import { after } from 'node:test';
import {
  CHROME,
  playwright,
} from '../../../../../tools/bloodjs/test/chrome.mts';
import { describe } from '../../../../../tools/compare/difference.mjs';
import { named } from '../../../../../tools/compare/names.mjs';
import { isCursorHidden } from './cursor.mjs';

const AT = 'http://localhost/';
/**
 * Only the document and its toolbar, in the same place in both. What is in sight doesn't stay there by itself when
 * something above it changes, because that depends on the number of steps in which a version changes the page.
 */
const LAYOUT = `
  .page-workspace { position: fixed; inset: 0 }
  .scroll-page { overflow-anchor: none }
  .library, .topbar, .writing, .scrim, .doc-stats { display: none }
`;
/** How much taller a field for a name can be than what it takes the place of, in pixels. */
const STEP = 10;
/** How high the controls of a component are, with their border. */
const CONTROLS = 42;
/**
 * What goes wrong in the original by itself: ProseMirror looks beside the cursor when somebody presses an arrow, although
 * that isn't in the document after a dialog with selected text was closed.
 */
const OWN_MISTAKE = /nextSibling.*\n\s*at skipIgnoredNodes/;
/** How long the versions have until they show the same, in milliseconds. Some things come a moment later. */
const WAITS = [0, 30, 100, 300, 1000, 2000];

export async function openBrowser() {
  const browser = await playwright.chromium.launch({ executablePath: CHROME });
  after(() => browser.close());
  return browser;
}

/** A page with one version. What goes wrong there is an error here. */
async function open(browser, files, side) {
  // The styles of components are there from the start, because what is close to the window depends on them.
  const styles = files.page + files.mdx + LAYOUT;
  const head = `<title>Test</title><style>${styles}</style>`;
  const found = {
    '/': [
      'text/html',
      `<!doctype html>${head}<body><script src="/tests.js"></script>`,
    ],
    '/tests.js': ['text/javascript', files[side]],
    '/mdx.css': ['text/css', files.mdx],
  };
  const page = await browser.newPage({
    viewport: { width: 1000, height: 800 },
  });
  page.errors = [];
  page.on('pageerror', (error) => page.errors.push(error.stack ?? error));
  page.on('popup', (other) => other.close());
  await page.route('**/*', (route) => {
    const [contentType, body] =
      found[new URL(route.request().url()).pathname] ?? [];
    return route.fulfill(
      body === undefined ? { status: 404 } : { contentType, body }
    );
  });
  return page;
}

export class Both {
  constructor(pages) {
    this.pages = pages;
  }
  static async open(browser, files) {
    return new Both(
      await Promise.all(
        ['theirs', 'ours'].map((side) => open(browser, files, side))
      )
    );
  }
  /** Runs a function of the page in both, and gives what each of them says. */
  says(name, ...given) {
    const ask = (page) =>
      page.evaluate(
        ([name, given]) => globalThis.tests[name](...given),
        [name, given]
      );
    return Promise.all(this.pages.map(ask));
  }
  /** Runs a function of the page in both, and gives what it says in the original. */
  async ask(name, ...given) {
    return (await this.says(name, ...given))[0];
  }
  /** Shows a document in both. */
  async show(content, address) {
    await Promise.all(this.pages.map((page) => page.goto(AT)));
    this.story = [`showing ${JSON.stringify([content, address])}`];
    /** Whether the original went wrong, so that nothing after that can be compared. */
    this.isOver = false;
    await this.ask('show', content, address);
    await this.compare();
  }
  /** Does something in both, and compares what came of it. */
  async do(name, act) {
    this.story.push(name);
    const wasNaming = await this.ask('isNaming');
    await this.says('placeCursor');
    await Promise.all(this.pages.map(act));
    await this.compare(wasNaming && !(await this.ask('isNaming')));
  }
  /**
   * Scrolls ours to where the original is, if that is only a step away for one of two reasons. When a name has been
   * written, the original gives the button beside it the focus while the field is still there. That is a bit taller, so
   * Chrome can scroll to where the button is no longer. And a page that gets shorter is scrolled to its end. In the
   * original that is further up, because a component has no controls for a moment when it gets others.
   */
  async stepAlike(hasWritten) {
    const [theirs, ours] = await this.says('scrolled');
    const by = ours.top - theirs.top;
    const isStep = Math.abs(by) <= STEP;
    const isAtEnd = Math.min(theirs.rest, ours.rest) < 1;
    const wasAtEnd = by > 0 && by < theirs.rest + 1 && theirs.rest < CONTROLS;
    if ((isStep && (hasWritten || isAtEnd)) || wasAtEnd)
      await this.pages[1].evaluate(
        (top) => globalThis.tests.scrollTo(top),
        theirs.top
      );
  }
  async compare(hasWritten = false) {
    let said;
    for (const wait of WAITS) {
      await new Promise((done) => setTimeout(done, wait));
      await this.stepAlike(hasWritten);
      const [theirs, ours] = await Promise.all(
        this.pages.map((page) => page.evaluate(() => globalThis.tests.look()))
      );
      if (this.pages[0].errors.some((one) => OWN_MISTAKE.test(one))) {
        this.pages[0].errors.length = 0;
        return void (this.isOver = true);
      }
      for (const { errors } of this.pages)
        if (errors.length) throw new Error(this.tell([`Error ${errors[0]}`]));
      said = different(theirs, ours);
      if (!said.length) return;
    }
    this.isOver = await this.isOriginalWrong();
    if (!this.isOver) throw new Error(this.tell(said));
  }
  /**
   * Whether the original shows something that it doesn't mean to. Its controls of a group come after the edit that makes
   * it one, so nothing opens the tab with the cursor then. Nor does that tab stay open after an edit that changes their
   * number, if the open one was pressed before: React keeps such a press, which changed nothing, and does it once more.
   * And now and then Chrome puts the cursor to the start of the document when that gets the focus, without the original
   * noticing.
   */
  async isOriginalWrong() {
    const [isLoose] = await this.says('hasLooseTab');
    const [isLost] = await this.says('isLost');
    const [theirs, ours] = await Promise.all(this.pages.map(isCursorHidden));
    return isLoose || isLost || (theirs && !ours);
  }
  /** What is different, and what was done before it. */
  tell(said) {
    const [shown, ...deeds] = this.story;
    const last = deeds.slice(-12).map((deed) => `  ${deed}`);
    return [...said, `After ${shown} and ${deeds.length} deeds:`, ...last].join(
      '\n'
    );
  }
  close() {
    return Promise.all(this.pages.map((page) => page.close()));
  }
}

/** The differences between two looks, as lines. */
function different(theirs, ours) {
  return Object.keys(theirs).flatMap((part) => {
    const lines = [theirs[part], ours[part]];
    const found = describe(...(part === 'page' ? named(...lines) : lines));
    return found
      .slice(0, 4)
      .flatMap(({ place, gone, came }) => [
        `${part}${place && ` in ${place}`}`,
        ...gone.slice(0, 8).map((line) => `  original ${line}`),
        ...came.slice(0, 8).map((line) => `  ours     ${line}`),
      ]);
  });
}
