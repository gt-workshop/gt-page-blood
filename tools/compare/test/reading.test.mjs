// Two pages that are the same for a person, and some that aren't.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { openBrowser } from '../browser.mjs';
import { describe as differences, spaced } from '../difference.mjs';
import { named } from '../names.mjs';
import { noise } from '../noise.mjs';
import { read } from '../page/read.mjs';

/** A dialog, a field, two menus and the frame of a saved editor, as the original writes them. */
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
  <img src="/gt-logo.svg"><svg data-slot="icon"></svg>
  <iframe class="custom-frame" src="/preview.html"></iframe>
  <main id="main">Text</main>`;

/**
 * The same with names that people can read, nothing in the closed menu, a logo with a hash in its name, and the page of
 * the frame as a text.
 */
const SAME = `
  <dialog open aria-labelledby="rename-title" aria-describedby="rename-body">
    <h2 id="rename-title">Rename</h2>
    <p id="rename-body">Give it a name.</p>
    <label for="name">Name</label><input id="name">
  </dialog>
  <button aria-controls="menu-file">File</button>
  <div class="menu" id="menu-file" inert></div>
  <button aria-controls="menu-(edit)">Edit</button>
  <div class="menu" id="menu-(edit)"><button>Undo</button></div>
  <img src="/assets/gt-logo-Ot7-sFdi.svg"><svg></svg>
  <iframe class="custom-frame" srcdoc="&lt;p>"></iframe>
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
      html.replace('aria-controls="menu-(edit)"', 'aria-controls="menu-file"'),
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

  async function seen(html, parts) {
    await page.setContent(html.replaceAll(/>\s+</g, '><'));
    await page.evaluate(() => {
      document.querySelector('.focus')?.focus();
      const caret = document.querySelector('.caret');
      if (caret) getSelection().collapse(caret, 1);
    });
    return page.evaluate(read, { noise, ...parts });
  }
  const lines = async (html) => (await seen(html)).page;
  async function compared(html) {
    const found = differences(
      ...named(await lines(ORIGINAL), await lines(html))
    );
    return found.flatMap(({ gone, came }) => [
      ...gone.map((line) => `- ${line}`),
      ...came.map((line) => `+ ${line}`),
    ]);
  }

  test('made-up ids, closed menus and names of files do not count', async () => {
    assert.deepEqual(await compared(SAME), []);
  });
  test('controls in a closed tab do not count, with all that they write around them', async () => {
    const group = (panel, file, bar) =>
      `<div class="jsx-block jsx-tabs"><div class="jsx-body"><div class="jsx-block" ${panel}><div class="jsx-body">
        <div class="jsx-block ${file}"><div class="jsx-controls">${bar}</div><div class="jsx-body">Text</div></div>
      </div></div></div></div>`;
    const isSame = async (panel) => {
      const dressed = 'jsx-tabs" data-docs="File" id="_r_1_';
      const one = await lines(group(panel, dressed, 'File'));
      const other = await lines(group(panel, '', ''));
      return !differences(one, other).length;
    };
    assert.ok(await isSame('role="tabpanel" hidden'));
    assert.ok(!(await isSame('role="tabpanel"')));
  });
  test('a part that is left out says nothing, and neither does the focus in it', async () => {
    const html = '<p>One</p><main><input class="focus" value="Two"></main>';
    const all = await seen(html);
    assert.match(all.page.join('\n'), /main\n\s+input/);
    assert.match(all.focus, /main > input\.focus$/);
    assert.deepEqual(all.selection, ['in the field: 0 to 0, ""']);
    const some = await seen(html, { without: 'nav, main' });
    assert.doesNotMatch(some.page.join('\n'), /main|input/);
    assert.match(some.page.join('\n'), /p "One"/);
    assert.equal(some.focus, '(left out)');
    assert.deepEqual(some.selection, ['(left out)']);
  });
  test('only some parts can be read', async () => {
    const html = '<p>One</p><main><i>Two</i></main><main>Three</main>';
    const { page } = await seen(html, { within: 'main' });
    assert.deepEqual(page, ['main', '  i "Two"', 'main "Three"']);
  });
  test('only the spaces in a spoken name do not count', () => {
    const one = ['heading "With Edit sourcenew"', '  button "Edit source"'];
    const said = (...lines) => differences(...spaced(one, lines));
    assert.deepEqual(
      said('heading "With Edit source new"', '  button "Edit source"'),
      []
    );
    assert.equal(said('heading "With Edit news"', one[1]).length, 1);
    assert.equal(said(one[0], 'button "Edit source"').length, 1);
  });
  test('the place of the caret does not count closed menus before it', async () => {
    const written = (menu) =>
      `<div contenteditable>One<div class="menu" inert>${menu}</div><b class="caret">Two</b></div>`;
    for (const menu of ['', '<button>Delete</button>']) {
      const [place] = (await seen(written(menu))).selection;
      assert.equal(place, 'div: 6 to 6');
    }
  });
  test('a caret has one place, in a text as well as around it', async () => {
    const holders = {
      'its end': ['b', 1],
      'the end of its text': ['text', 3],
      'an empty line': ['p:last-child', 0],
    };
    await page.setContent(
      '<div contenteditable><p>One <b>Two</b></p><p><br></p></div>'
    );
    const places = [];
    for (const [query, at] of Object.values(holders)) {
      await page.evaluate(
        ([query, at]) => {
          const { firstChild } = document.querySelector('b');
          const isText = query === 'text';
          const holder = isText ? firstChild : document.querySelector(query);
          getSelection().collapse(holder, at);
        },
        [query, at]
      );
      const { selection } = await page.evaluate(read, { noise });
      places.push(selection[1]);
    }
    assert.match(places[0], /^caret at \d/);
    assert.equal(places[1], places[0]);
    assert.equal(places[2], 'caret in an empty line');
  });
  for (const [name, [change, expected]] of Object.entries(CHANGES))
    test(name, async () => {
      assert.deepEqual(await compared(change(SAME)), expected);
    });
});
