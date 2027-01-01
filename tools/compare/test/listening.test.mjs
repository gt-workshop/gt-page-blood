// What a browser may take for the aim of a tap nearby, on a small page.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openBrowser } from '../browser.mjs';
import { listening } from '../listening.mjs';

let own;
before(async () => {
  own = await openBrowser();
});
after(() => own.browser.close());

test('elements that listen are named, if somebody can hit them', async () => {
  const page = await own.browser.newPage();
  await page.setContent(`
    <div class="window  open">Text <button>Close</button></div>
    <div class="empty"></div>
    <div class="closed" hidden>Text</div>
    <p>Text</p>
    <section>Text</section>`);
  await page.evaluate(() => {
    for (const one of document.querySelectorAll('div, button'))
      one.addEventListener('click', () => {});
    document.querySelector('p').onmousemove = () => {};
    // No browser looks for these.
    document.querySelector('section').addEventListener('keydown', () => {});
  });
  const devtools = await page.context().newCDPSession(page);
  assert.deepEqual(await listening(devtools), ['div.open.window', 'p']);
  await page.close();
});
