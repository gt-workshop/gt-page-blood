// Breaks the original in the ways in which a new version may be wrong, and expects each mistake to be found, and
// nothing else. Needs the original at http://localhost:9464.
import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { openBrowser } from '../browser.mjs';
import { compare } from '../difference.mjs';
import { few } from '../documents.mjs';
import { play } from '../play.mjs';
import { breakIt } from './broken.mjs';

const original = process.env.GT_PAGE_ORIGINAL ?? 'http://localhost:9464';
const answers = await fetch(original).then(
  (response) => response.ok,
  () => false
);

/** Opens the file menu, copies the document, downloads it and types a word. */
const scene = {
  name: 'a bit of everything',
  stored: { documents: few() },
  async play({ click, clickText, type, press, capture }) {
    await capture('at rest');
    const file = () =>
      click('button', 'Letter to Ada', { in: ['banner'], time: 0 });
    await file();
    await capture('menu');
    await click('button', 'Copy as MDX');
    await capture('copied');
    await file();
    await click('button', 'Download MDX');
    await capture('downloaded');
    await clickText('stayed in.', { side: 'end' });
    await type(' Wet');
    await capture('typed');
    await press('Mod+b', { time: 0 });
    await capture('bold');
  },
};

/**
 * What is broken, and in which parts each capture has to differ because of it. `otherwise` is for the captures that
 * aren't named. A capture without any may not differ.
 */
const MISTAKES = {
  'a button is one pixel lower': {
    style: '[aria-label^="Bold"] { transform: translateY(1px) }',
    found: { otherwise: ['picture'] },
  },
  'a color is off by one': {
    style: 'header { background: #fefefe !important }',
    found: { otherwise: ['picture'] },
  },
  'a message goes away too soon': {
    script: `const wait = setTimeout;
      window.setTimeout = (run, ms, ...more) => wait(run, ms === 2000 ? 500 : ms, ...more);`,
    found: { copied: ['page', 'accessibility', 'picture'] },
  },
  'a text in two pieces is no mistake': {
    script: `setTimeout(() => document.querySelector('.new-doc').lastChild.splitText(3), 500);`,
    found: {},
  },
  'the title of the window is another one': {
    script: `new MutationObserver(() => {
        if (document.title && !document.title.endsWith('!')) document.title += '!';
      }).observe(document, { subtree: true, childList: true, characterData: true });`,
    found: { otherwise: ['title', 'page', 'accessibility'] },
  },
  'a document is stored in another form': {
    script: `const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value) { return put.call(this, { ...value, extra: 1 }); };`,
    found: { typed: ['stored'], bold: ['stored'] },
  },
  'a copied text ends with a space': {
    script: `const Item = ClipboardItem;
      window.ClipboardItem = class extends Item {
        constructor(data) {
          const text = Promise.resolve(data['text/plain']).then((blob) => new Blob([blob, ' '], { type: 'text/plain' }));
          super({ ...data, 'text/plain': text });
        }
      };`,
    found: { copied: ['clipboard'] },
  },
  'a downloaded file has another name and text': {
    script: `const click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () { this.download = 'x' + this.download; click.call(this); };
      const { createObjectURL } = URL;
      URL.createObjectURL = (blob) => createObjectURL(new Blob([blob, 'more']));`,
    found: { downloaded: ['files'] },
  },
  'the page asks another server': {
    script: `setTimeout(() => { fetch('https://example.com/count').catch(() => {}); }, 100);`,
    found: { 'at rest': ['requests', 'messages'] },
  },
  'something is written to the console': {
    script: `setTimeout(() => console.warn('careful'), 100);`,
    found: { 'at rest': ['messages'] },
  },
  'an error is not caught': {
    script: `setTimeout(() => { throw new Error('oh'); }, 100);`,
    found: { 'at rest': ['messages'] },
  },
  'a key does nothing': {
    script: `addEventListener('keydown', (event) => { if (event.key === 'b') event.stopImmediatePropagation(); }, true);`,
    found: { bold: ['page', 'accessibility', 'picture'] },
  },
  'the caret is somewhere else': {
    script: `addEventListener('keyup', (event) => {
        if (event.key === 't') getSelection().modify('move', 'backward', 'character');
      });`,
    found: { typed: ['selection', 'picture'], bold: ['selection', 'picture'] },
  },
  'a menu loses the focus': {
    script: `addEventListener('focusin', (event) => {
        if (event.target.closest('.menu')) event.target.blur();
      });`,
    found: { menu: ['focus', 'page', 'accessibility'] },
  },
};

const LANES = 6;
describe(
  'mistakes',
  { concurrency: LANES, skip: !answers && `${original} doesn't answer` },
  () => {
    const lanes = Array.from({ length: LANES }, openBrowser);
    after(async () => {
      for (const { browser } of await Promise.all(lanes)) await browser.close();
    });

    /** Plays the scene in one version, in a browser that no other test uses at the time. */
    let turn = 0;
    async function see(url, without) {
      const lane = turn++ % LANES;
      const played = lanes[lane].then(async (own) => [
        own,
        await play(scene, { url }, { ...own, without }),
      ]);
      lanes[lane] = played.then(([own]) => own);
      const [, { captures, failure }] = await played;
      assert.ifError(failure);
      return captures;
    }
    let first;
    const right = () => (first ??= see(original));
    async function wrong(mistake, without) {
      const broken = await breakIt(original, mistake);
      return see(broken.url, without).finally(broken.stop);
    }

    test('a copy without a mistake is the same', async () => {
      const [one, two] = await Promise.all([right(), wrong({})]);
      for (const [i, capture] of one.entries())
        assert.equal(compare(capture, two[i])?.said.join('\n'), undefined);
    });

    test('a mistake in a part that is left out does not count', async () => {
      const without = '.real-page, .stats-slot';
      const style = `.real-page { color: red !important }
        .stats-slot { visibility: hidden !important }`;
      const [one, two] = await Promise.all([
        see(original, without),
        wrong({ style }, without),
      ]);
      const all = await right();
      for (const [i, capture] of one.entries()) {
        assert.equal(compare(capture, two[i])?.said.join('\n'), undefined);
        assert.ok(compare(capture, all[i]).parts.includes('picture'));
      }
    });

    for (const [name, { found, ...mistake }] of Object.entries(MISTAKES))
      test(name, async () => {
        const [one, two] = await Promise.all([right(), wrong(mistake)]);
        for (const [i, capture] of one.entries()) {
          const difference = compare(capture, two[i]);
          const expected = found[capture.name] ?? found.otherwise ?? [];
          assert.deepEqual(
            (difference?.parts ?? []).toSorted(),
            expected.toSorted(),
            `${capture.name}\n${difference?.said.join('\n')}`
          );
        }
      });
  }
);
