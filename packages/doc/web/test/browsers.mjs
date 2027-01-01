// Browsers with a page that has both views.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after } from 'node:test';
import { CHROME, playwright } from '../../../../tools/bloodjs/test/chrome.mts';
import { root } from './build.mjs';

const { chromium, devices, firefox, webkit } = playwright;
/** How each of them is started. WebKit is the engine of Safari. A phone is a browser that says it is on one. */
const BROWSERS = {
  chrome: { launch: () => chromium.launch({ executablePath: CHROME }) },
  webkit: { launch: () => webkit.launch() },
  firefox: { launch: () => firefox.launch() },
  android: {
    launch: () => chromium.launch({ executablePath: CHROME }),
    device: devices['Pixel 7'],
  },
  iphone: { launch: () => webkit.launch(), device: devices['iPhone 15'] },
};
/** Starts a browser. */
export async function launch(name) {
  const { launch, device } = BROWSERS[name];
  const browser = await launch();
  return {
    name,
    newPage: () => browser.newPage(device),
    close: () => browser.close(),
  };
}
/** Starts a browser for one test, which is closed after that. */
export async function start(name) {
  const browser = await launch(name);
  after(() => browser.close());
  return browser;
}
/** What the original's stylesheet has for the document, as far as it says where things are. */
export const STYLE = `
  body { margin: 0; font: 17px/1.72 sans-serif }
  .ProseMirror { position: relative; outline: none; white-space: break-spaces; word-wrap: break-word }
  .ProseMirror [contenteditable=false] { white-space: normal }
  .ProseMirror img:not(.ProseMirror-separator) { width: 100%; height: 40px; display: block }
  .ProseMirror-hideselection *::selection { background: transparent }
  .ProseMirror table { width: 100%; border-collapse: collapse; table-layout: fixed }
  .ProseMirror pre { white-space: pre-wrap }
`;
/** What a page has for long documents. */
const FAR = readFileSync(join(root, 'apps/web/page/far.css'), 'utf8');
const PAGE = `<!doctype html><meta charset="utf-8"><title>Test</title><style>${STYLE}${FAR}</style><body>`;
/** A page with a script. What goes wrong there is an error here. */
export async function open(browser, script) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error));
  // It has an address, because Safari says nothing about what goes wrong in a page without one.
  await page.route('**/*', (route) =>
    route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html', body: PAGE })
      : route.abort()
  );
  await page.goto('http://localhost/');
  await page.addScriptTag({ content: script });
  if (errors.length) throw errors[0];
  return page;
}
