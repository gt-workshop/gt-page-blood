// When something gets longer, a browser scrolls so that what somebody sees stays in its place. It goes by the text at the
// upper edge of the window, and has to do so too if that was far away before.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { open, start } from './browsers.mjs';

const names = (process.env.BROWSERS ?? 'chrome,webkit,firefox').split(',');
const TEXT = `${'one two three '.repeat(20)}<a href="#">four</a>`;

/** Scrolls into a block that was left out so far, makes its text longer there, and says by how much the window scrolled. */
async function jump(text) {
  const moment = async () => {
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
  };
  document.body.innerHTML = `<div class="ProseMirror" style="width: 300px"><p>${text}</p></div>`;
  const root = document.body.firstChild;
  const { height } = root.firstChild.getBoundingClientRect();
  root.innerHTML =
    `<p class="far" style="--far-height: ${height}px">${text}</p>`.repeat(60);
  await moment();
  const block = root.children[30];
  scrollTo(0, block.getBoundingClientRect().top + 40);
  await moment();
  for (const near of [...root.children].slice(20, 40))
    near.classList.remove('far');
  await moment();
  const before = scrollY;
  block.firstChild.insertData(200, 'more words '.repeat(20));
  await moment();
  return scrollY - before;
}
for (const name of names)
  test(`${name} goes by a text again that was far away`, async () => {
    const page = await open(await start(name), 'void 0');
    assert.equal(await page.evaluate(jump, TEXT), 0);
  });
