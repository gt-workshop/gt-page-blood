// Shows pages in Chrome, and takes what it tells screen readers about them, with all that it takes to draw them.
import { CHROME, playwright } from '../../../tools/bloodjs/test/chrome.mts';

const STYLES = [
  ...['display', 'visibility', 'position', 'overflow-x', 'overflow-y'],
  'white-space-collapse',
];
/** What a page knows about its elements and a snapshot of it doesn't. */
const SETS = {
  focus: ':focus',
  modal: ':modal',
  popover: ':popover-open',
  invalid: ':invalid',
  required: ':required',
};

/** The triangle of a `summary` counts as a word before a space at its start. In the app every one starts with words. */
const PAGE =
  '<!doctype html><html lang=en-US><title>Page</title><style>summary{list-style:none}</style>';

/** Runs in the page: shows it, and does what has happened in it. */
function show({ html, acts }) {
  for (const one of document.querySelectorAll('dialog[open]')) one.close();
  document.activeElement?.blur?.();
  document.body.innerHTML = html;
  // Where elements can't be in each other, the browser makes two of one.
  for (const one of document.querySelectorAll('[id]'))
    if (document.getElementById(one.id) !== one) one.remove();
  for (const [what, number] of acts) {
    const e = document.querySelector(`[data-i="${number}"]`);
    if (!e?.isConnected) continue;
    if (what === 'wrong' && !e.required && e.willValidate)
      e.setCustomValidity('wrong');
    if (what === 'modal' && !e.open) e.showModal?.();
    if (what === 'popover') e.showPopover?.();
    if (what === 'focus') e.focus();
  }
}

/** Starts Chrome. `options` are more of them for Playwright. */
export async function openChrome(options = {}) {
  const browser = await playwright.chromium.launch({
    executablePath: CHROME,
    ...options,
  });
  const page = await browser.newPage();
  const devtools = await page.context().newCDPSession(page);
  await page.route('**/*', (route) =>
    route.fulfill({ contentType: 'text/html', body: PAGE })
  );
  const begin = () => page.goto('http://access.test/');
  await begin();
  return {
    page,
    close: () => browser.close(),
    /**
     * What Chrome knows about a page, as `written` of written.mjs takes it. In a tab that has shown many pages, it says something
     * else about one in some thousands. `isNew` gives a page a document of its own.
     */
    async look(made, isNew = false) {
      if (isNew) await begin();
      await page.evaluate(show, made);
      return capture(devtools);
    },
  };
}

/** Takes all that there is to know about the page that is shown now. */
export async function capture(devtools) {
  const { nodes } = await devtools.send('Accessibility.getFullAXTree');
  const snapshot = await devtools.send('DOMSnapshot.captureSnapshot', {
    computedStyles: STYLES,
    includeDOMRects: true,
  });
  const { root: top } = await devtools.send('DOM.getDocument', { depth: 0 });
  const sets = {};
  for (const [name, selector] of Object.entries(SETS)) {
    const { nodeIds } = await devtools.send('DOM.querySelectorAll', {
      nodeId: top.nodeId,
      selector,
    });
    const found = nodeIds.map((nodeId) =>
      devtools.send('DOM.describeNode', { nodeId })
    );
    sets[name] = (await Promise.all(found)).map(
      ({ node }) => node.backendNodeId
    );
  }
  return { nodes, snapshot, sets };
}
export { STYLES };
