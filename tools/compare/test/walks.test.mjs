// What somebody does by chance in the engines of Safari and Firefox, without a browser.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEVICES } from '../engines/devices.mjs';
import { walk } from '../engines/walks.mjs';

const told = ({ look, size, blocks, stored }) =>
  JSON.stringify([look, size, blocks, stored]);

test('a number always gives the same walk', () => {
  for (const device of [undefined, ...Object.values(DEVICES)]) {
    const one = (number) => told(walk(number, 20, device));
    assert.equal(one(7), one(7));
    assert.notEqual(one(7), one(8));
  }
});

test('a walk on a device has the size of its screen, upright or on its side', () => {
  for (const { sizes, options } of Object.values(DEVICES)) {
    assert.ok(options.hasTouch && options.isMobile);
    const device = { sizes, options };
    const seen = new Set();
    for (let number = 0; number < 30; number++) {
      const { size } = walk(number, 20, device);
      assert.ok(sizes.some((one) => String(one) === String(size)));
      seen.add(size[0] < size[1]);
    }
    assert.equal(seen.size, 2);
  }
});

test('a walk can lose documents, with their versions and their places', () => {
  const numbers = Array.from({ length: 50 }, (_, i) => i);
  for (const number of numbers) {
    const whole = walk(number, 20);
    for (const blocks of [whole.blocks.slice(1), []]) {
      const { steps, stored } = whole.with({ blocks });
      assert.equal(steps.length, 20);
      // An app without documents would make one itself.
      assert.equal(stored.documents.length, Math.max(1, blocks.length));
      const ids = new Set(stored.documents.map(({ id }) => id));
      const { settings } = stored;
      const named = [
        ...stored.versions.map(({ id }) => id),
        ...(settings['document-folders'] ?? []).flatMap(({ files }) => files),
        ...(settings['document-order'] ?? []),
        ...(settings.active ? [settings.active] : []),
      ];
      for (const id of named) assert.ok(ids.has(id), `${id} in ${number}`);
    }
  }
});
