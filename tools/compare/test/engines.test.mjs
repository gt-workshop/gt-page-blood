// Breaks the original, and expects a walk through it and the real one to find that in the engines of Safari and Firefox, or
// in the one that ENGINE names. Needs the original at http://localhost:9464.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, before, describe, test } from 'node:test';
import { few } from '../documents.mjs';
import { walkBoth } from '../engines/both.mjs';
import { DEVICES } from '../engines/devices.mjs';
import { isThere } from '../get.mjs';
import { breakIt } from './broken.mjs';

const original = process.env.GT_PAGE_ORIGINAL ?? 'http://localhost:9464';
const answers = await isThere(original);
const playwright = createRequire(
  new URL('../../../apps/web/package.json', import.meta.url)
)('playwright-core');

/** Asks for a folder and gives it a name. */
const walk = {
  size: [1280, 800],
  stored: { documents: few(), versions: [], settings: {} },
  steps: [
    {
      act: (page) => page.getByRole('button', { name: 'New folder' }).click(),
    },
    { act: (page) => page.keyboard.type('Recipes') },
    { act: (page) => page.keyboard.press('Enter') },
  ],
};
/** What is broken, at which moment that shows, and in which parts. */
const MISTAKES = {
  'a button is one pixel lower': {
    style: '[aria-label^="Bold"] { transform: translateY(1px) }',
    at: 0,
    parts: ['picture'],
  },
  'a dialog loses the focus': {
    script: `addEventListener('focusin', ({ target }) => { if (target.closest('dialog')) target.blur(); });`,
    at: 1,
    parts: ['page', 'focus'],
  },
  'a key does nothing': {
    script: `addEventListener('keydown', (event) => { if (event.key === 'Enter') event.preventDefault(); });`,
    at: 3,
    parts: ['page', 'stored'],
  },
  'an error is not caught': {
    script: `setTimeout(() => { throw new Error('oh'); }, 100);`,
    at: 0,
    parts: ['messages'],
  },
};

const { ENGINE } = process.env;
for (const engine of ENGINE ? [ENGINE] : ['webkit', 'firefox'])
  describe(engine, { skip: !answers && `${original} doesn't answer` }, () => {
    let browsers;
    before(async () => {
      const launch = () => playwright[engine].launch();
      browsers = await Promise.all([launch(), launch()]);
    });
    after(() => Promise.all(browsers.map((browser) => browser.close())));

    async function compare({ style, script }, one = walk) {
      const broken = await breakIt(original, { style, script });
      const urls = [original, broken.url];
      const sides = browsers.map((browser, i) => ({ browser, url: urls[i] }));
      return walkBoth(sides, one).finally(broken.stop);
    }

    test('a copy without a mistake is the same', async () => {
      const { at, both, difference } = await compare({});
      assert.equal(at, undefined, difference?.said.join('\n'));
      for (const { captures } of both) assert.equal(captures.length, 4);
    });

    for (const [name, { at, parts, ...mistake }] of Object.entries(MISTAKES))
      test(name, async () => {
        const found = await compare(mistake);
        assert.equal(found.at, at, found.difference?.said.join('\n'));
        for (const part of parts)
          assert.ok(found.difference.parts.includes(part), part);
      });

    // Only Safari's engine is on these.
    const devices = engine === 'webkit' ? Object.entries(DEVICES) : [];
    for (const [name, device] of devices)
      test(`a finger does nothing on an ${name}`, async () => {
        /** Opens the library, or closes it. */
        const act = async (page) => {
          const library = { name: 'Toggle library', exact: true };
          const button = page.getByRole('button', library);
          const { x, y } = await button.boundingBox();
          await page.touchscreen.tap(x + 5, y + 5);
        };
        const [size] = device.sizes;
        const tapped = { ...walk, device, size, steps: [{ act }] };
        const same = await compare({}, tapped);
        assert.equal(same.at, undefined, same.difference?.said.join('\n'));
        const script = `addEventListener('touchstart', (event) => event.preventDefault(), { passive: false });`;
        const found = await compare({ script }, tapped);
        assert.equal(found.at, 1);
        assert.ok(found.difference.parts.includes('page'));
      });

    test('a version that goes somewhere else can’t go on', async () => {
      const { at, both, pictures } = await compare({
        script: `addEventListener('click', () => { location.href = '/legal'; });`,
      });
      assert.equal(at, 1);
      assert.equal(both[0].failure, undefined);
      assert.match(both[1].failure.message, /never came to rest/);
      assert.equal(pictures.length, 2);
    });
  });
