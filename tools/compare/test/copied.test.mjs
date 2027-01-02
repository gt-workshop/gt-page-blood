// What counts when what somebody copied in Chrome and in a native window is compared.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openBrowser } from '../browser.mjs';
import { NOTHING, pack, unpack } from '../clipboard.mjs';
import { compareCopied } from '../native/copied.mjs';
import { noise } from '../noise.mjs';
import { readCopied } from '../page/copied.mjs';

let browser;
before(async () => {
  ({ browser } = await openBrowser());
});
after(() => browser.close());

const clip = (html, text = 'Hill') => ({
  'text/html': html,
  'text/plain': text,
});
const compare = (theirs, ours) =>
  compareCopied(theirs, ours, () => browser.newPage());

/** As Chrome writes a copied title, and in fewer words that come to the same. */
const THEIRS =
  '<h2 id="_r_7_-title" style="margin: 0px; color: rgb(10, 20, 30); font-weight: 600; orphans: 2;">Hill</h2>';
const OURS =
  '<h2 id="delete-title" style="font-weight:600;margin:0;orphans:2;color:#0a141e">Hill</h2>';

test('the same in other words is the same', async () => {
  assert.deepEqual(await compare(clip(THEIRS), clip(OURS)), []);
  assert.deepEqual(await compare(undefined, undefined), []);
});

test('what Windows wants around a piece of HTML doesn’t count', async () => {
  assert.deepEqual(await compare(clip(pack(THEIRS)), clip(OURS)), []);
  assert.deepEqual(await compare(clip(pack(THEIRS)), clip(pack(OURS))), []);
  assert.deepEqual([unpack(pack(OURS)), unpack(OURS)], [OURS, OURS]);
});

test('the plain text has to be the same, letter for letter', async () => {
  assert.deepEqual(await compare(clip(THEIRS), clip(OURS, 'Hill\n')), [
    'The copied text is “Hill⏎” and should be “Hill”',
  ]);
});

test('where a picture that isn’t there begins, and who has the focus first, are the same too', async () => {
  const [theirs, ours] = [
    '<button autofocus="" style="background: 0 0">Close</button>',
    '<button style="background: none">Close</button>',
  ].map((html) => clip(html, 'Close'));
  assert.deepEqual(await compare(theirs, ours), []);
});

test('another style is only named where it begins', async () => {
  const [theirs, ours] = ['rgb(1, 2, 3)', 'rgb(1, 2, 4)'].map((color) =>
    clip(`<div style="color: ${color}"><p>Hill <b>top</b></p></div>`)
  );
  const [said, ...others] = await compare(theirs, ours);
  assert.match(said, /^In the copied HTML, <div> has .*color rgb\(1, 2, 4\)/);
  assert.deepEqual(others, []);
});

test('another element, attribute or text is named with what is around it', async () => {
  for (const [ours, said] of [
    ['<p>Hill <i>top</i></p>', 'in <p> there is <i> instead of <b>'],
    ['<p>Hill <b>foot</b></p>', 'in <b> there is “foot” instead of “top”'],
    [
      '<p>Hill <b data-id="1">top</b></p>',
      'in <p> there is <b data-id="1"> instead of <b>',
    ],
    ['<p>Hill </p>', 'in <p> there is nothing instead of <b>'],
  ])
    assert.deepEqual(
      await compare(clip('<p>Hill <b>top</b></p>'), clip(ours)),
      [`In the copied HTML, ${said}`]
    );
});

test('whether something was copied at all', async () => {
  assert.deepEqual(await compare(clip(THEIRS), undefined), [
    'Nothing was copied',
  ]);
  assert.deepEqual(await compare(undefined, clip(OURS)), [
    'Something was copied that the original doesn’t copy',
  ]);
  // What was there before the scene stays when somebody cuts an empty selection.
  assert.deepEqual(await compare({ 'text/plain': NOTHING }, undefined), []);
});

test('a copy in a page is told in lines, without the order of its styles', async () => {
  const page = await browser.newPage();
  const html = `<div id="root"><p title="One" style="margin: 0px; color: red;">Hill</p>${THEIRS}</div>`;
  assert.deepEqual(
    (await page.evaluate(readCopied, { html, noise })).split('\n'),
    [
      'html',
      '  head',
      '  body',
      '    p style="color: red; margin: 0px" title="One"',
      '      "Hill"',
      '    h2 id="(made up)" style="color: rgb(10, 20, 30); font-weight: 600; margin: 0px; orphans: 2"',
      '      "Hill"',
    ]
  );
});
