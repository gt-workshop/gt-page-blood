/**
 * Compares what two versions of a page do: takes the same steps in both, and
 * looks after each at the address, the focus, what is open and what it says.
 */
import type { Browser, Page } from 'playwright-core';
import { ownClipboard } from './browsers.ts';

export type Walk = {
  name: string;
  path: string;
  width: number;
  /** What to do, in words, and how. */
  steps: [string, Step][];
};
type Step = (page: Page) => Promise<unknown>;

/** How long both versions may take to agree, in milliseconds. */
const PATIENCE = 2500;

/** What a step can change, one thing in each line. This runs inside of the page. */
function look() {
  const name = (one: Element | null) =>
    one &&
    [
      one.localName +
        (one.id && !/^(?:_r_|list-)/i.test(one.id) && `#${one.id}`),
      one.getAttribute('aria-label') ?? one.textContent.trim().slice(0, 40),
      one.closest('dialog, aside, header, main, nav')?.localName,
    ].join(' | ');
  const names = (selector: string) =>
    Array.from(document.querySelectorAll(selector), name).join(', ');
  return [
    `address: ${location.pathname}${location.search}${location.hash}`,
    `title: ${document.title}`,
    `scrolled: ${Math.round(scrollY)}`,
    `focus: ${name(document.activeElement)}`,
    `windows: ${names('dialog[open]')}`,
    `open: ${names('[aria-expanded="true"], details[open]')}`,
    `current: ${names('[aria-current]')}`,
    `chosen: ${names('[aria-selected="true"]')}`,
    `says: ${Array.from(document.querySelectorAll('[aria-live], output'), (one) => one.textContent).join(', ')}`,
    `theme: ${document.documentElement.dataset.theme}`,
    `entries: ${history.length}`,
  ];
}

/** Takes a walk in both versions. Gives what differs after each step in words, and all that was seen in each. */
export async function compareWalk(
  { path, width, steps }: Walk,
  versions: { browser: Browser; site: string }[]
) {
  const contexts = await Promise.all(
    versions.map(({ browser, site }) =>
      browser.newContext({
        baseURL: site,
        colorScheme: 'light',
        reducedMotion: 'reduce',
        viewport: { width, height: 800 },
      })
    )
  );
  await Promise.all(contexts.map(ownClipboard));
  const pages = await Promise.all(
    contexts.map(async (context) => {
      const page = await context.newPage();
      await page.goto(path, { waitUntil: 'networkidle' });
      return page;
    })
  );
  const see = () => Promise.all(pages.map((page) => page.evaluate(look)));
  const attempt = (page: Page, step: Step) =>
    step(page).then(
      () => 'done',
      (error: Error) => error.message.split('\n')[0]!
    );
  const found: string[] = [];
  const seen = versions.map((): string[] => []);
  for (const [words, step] of steps) {
    const went = await Promise.all(pages.map((page) => attempt(page, step)));
    // Something that comes late could still make them differ.
    await pages[0]!.waitForTimeout(100);
    const until = performance.now() + PATIENCE;
    let looks = await see();
    while (looks[0]!.join() !== looks[1]!.join() && performance.now() < until) {
      await pages[0]!.waitForTimeout(50);
      looks = await see();
    }
    const [mine, theirs] = looks.map((one, i) => [`step: ${went[i]}`, ...one]);
    for (const [i, one] of [mine!, theirs!].entries())
      seen[i]!.push(`After ${words}`, ...one.map((line) => '  ' + line), '');
    const wrong = mine!.flatMap((line, i) =>
      line === theirs![i] ? [] : [`  ours:   ${line}\n  theirs: ${theirs![i]}`]
    );
    if (wrong.length) found.push(`After ${words}\n${wrong.join('\n')}`);
  }
  await Promise.all(contexts.map((context) => context.close()));
  return { found, seen: seen.map((lines) => lines.join('\n')) };
}
