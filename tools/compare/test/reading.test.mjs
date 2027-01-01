// Two pages that are the same for a person, and some that aren't.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { openBrowser } from '../browser.mjs';
import { describe as differences } from '../difference.mjs';
import { named } from '../names.mjs';
import { noise } from '../noise.mjs';
import { read } from '../page/read.mjs';

/** A dialog, a field and two menus, as the original writes them. */
const ORIGINAL = `
  <dialog open aria-labelledby="_r_1_-title" aria-describedby="_r_1_-body">
    <h2 id="_r_1_-title">Rename</h2>
    <p id="_r_1_-body">Give it a name.</p>
    <label for="_r_2_">Name</label><input id="_r_2_">
  </dialog>
  <button aria-controls="_r_3_">File</button>
  <div class="menu" id="_r_3_" inert><button id="_r_4_">Rename</button></div>
  <button aria-controls="_r_5_">Edit</button>
  <div class="menu" id="_r_5_"><button>Undo</button></div>
  <main id="main">Text</main>`;

/** The same with names that people can read, and nothing in the closed menu. */
const SAME = `
  <dialog open aria-labelledby="rename-title" aria-describedby="rename-body">
    <h2 id="rename-title">Rename</h2>
    <p id="rename-body">Give it a name.</p>
    <label for="name">Name</label><input id="name">
  </dialog>
  <button aria-controls="menu-file">File</button>
  <div class="menu" id="menu-file" inert></div>
  <button aria-controls="menu-edit">Edit</button>
  <div class="menu" id="menu-edit"><button>Undo</button></div>
  <main id="main">Text</main>`;

/** What is changed in the second page, and what has to be said about it. */
const CHANGES = {
  'another element gives the name': [
    (html) =>
      html.replace(
        'aria-labelledby="rename-title"',
        'aria-labelledby="rename-body"'
      ),
    [
      '- dialog … aria-labelledby="h2 Rename"',
      '+ dialog … aria-labelledby="p Give it a name."',
    ],
  ],
  'nothing gives the name': [
    (html) => html.replace('id="rename-title"', ''),
    [
      '- dialog … aria-labelledby="h2 Rename"',
      '+ dialog … aria-labelledby="nothing"',
    ],
  ],
  'a button opens the other menu': [
    (html) =>
      html.replace('aria-controls="menu-edit"', 'aria-controls="menu-file"'),
    [
      '- button … aria-controls="div.menu"',
      '+ button … aria-controls="div.menu inert"',
    ],
  ],
  'an id that people may use is another one': [
    (html) => html.replace('id="main"', 'id="content"'),
    ['- main … id="main"', '+ main … id="content"'],
  ],
  'a new element comes before the others': [
    (html) => `<p>New</p>${html}`,
    ['+ p "New"'],
  ],
  'a closed menu has another attribute': [
    (html) =>
      html.replace('id="menu-file" inert', 'id="menu-file" inert hidden'),
    ['- div.menu inert', '+ div.menu hidden inert'],
  ],
  'an open menu has another row': [
    (html) =>
      html.replace(
        '<button>Undo</button>',
        '<button>Undo</button><button>Redo</button>'
      ),
    ['+ button "Redo"'],
  ],
};

describe('reading', () => {
  let browser;
  let page;
  before(async () => {
    ({ browser } = await openBrowser());
    page = await browser.newPage();
    await page.route('**/*', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })
    );
    await page.goto('http://localhost:1/');
  });
  after(() => browser.close());

  async function lines(html) {
    await page.setContent(html.replaceAll(/>\s+</g, '><'));
    return (await page.evaluate(read, noise)).page;
  }
  async function compared(html) {
    const found = differences(
      ...named(await lines(ORIGINAL), await lines(html))
    );
    return found.flatMap(({ gone, came }) => [
      ...gone.map((line) => `- ${line}`),
      ...came.map((line) => `+ ${line}`),
    ]);
  }

  test('made-up ids and closed menus do not count', async () => {
    assert.deepEqual(await compared(SAME), []);
  });
  for (const [name, [change, expected]] of Object.entries(CHANGES))
    test(name, async () => {
      assert.deepEqual(await compared(change(SAME)), expected);
    });
});
