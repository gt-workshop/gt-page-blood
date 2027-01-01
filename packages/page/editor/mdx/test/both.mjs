// Somebody who does the same in both versions of GT Page, with a real mouse and real keys.
import { after } from 'node:test';
import { describe } from '../../../../../tools/compare/difference.mjs';
import { named } from '../../../../../tools/compare/names.mjs';
import { require } from './folders.mjs';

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
/** How long the versions have until they show the same, in milliseconds. Some things come a moment later. */
const WAITS = [0, 30, 100, 300, 1000, 2000];

export async function openBrowser() {
  const browser = await require('playwright-core').chromium.launch({
    channel: 'chrome',
  });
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
  /** Runs a function of the page in both, and gives what it says in the original. */
  async ask(name, ...given) {
    const ask = (page) =>
      page.evaluate(
        ([name, given]) => globalThis.tests[name](...given),
        [name, given]
      );
    return (await Promise.all(this.pages.map(ask)))[0];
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
    await Promise.all(this.pages.map(act));
    if (wasNaming && !(await this.ask('isNaming'))) await this.stepAlike();
    await this.compare();
  }
  /**
   * When a name has been written, the original gives the button beside it the focus while the field is still there. That is
   * a bit taller, so Chrome can scroll a step to where the button is no longer.
   */
  async stepAlike() {
    const [theirs, ours] = this.pages;
    const scrolled = (page) => page.evaluate(() => globalThis.tests.scrolled());
    const to = await scrolled(theirs);
    if (Math.abs(to - (await scrolled(ours))) > STEP) return;
    await ours.evaluate((to) => globalThis.tests.scrollTo(to), to);
  }
  async compare() {
    let said;
    for (const wait of WAITS) {
      await new Promise((done) => setTimeout(done, wait));
      const [theirs, ours] = await Promise.all(
        this.pages.map((page) => page.evaluate(() => globalThis.tests.look()))
      );
      for (const { errors } of this.pages)
        if (errors.length) throw new Error(this.tell([`Error ${errors[0]}`]));
      said = different(theirs, ours);
      if (!said.length) return;
    }
    const [theirs] = this.pages;
    this.isOver = await theirs.evaluate(() => globalThis.tests.hasLooseTab());
    if (!this.isOver) throw new Error(this.tell(said));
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
