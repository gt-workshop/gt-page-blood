// What people read about Google Docs is word for word what the original says.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as editor from '../../../apps/page/src/editor/messages.en-US.ts';
import * as library from '../../../apps/page/src/library/messages.en-US.ts';
import * as workspace from '../../../apps/page/src/workspace/messages.en-US.ts';

/** Every text in an object, however deep. */
const textsIn = (value) =>
  typeof value === 'string'
    ? [value]
    : value && typeof value === 'object'
      ? Object.values(value).flatMap(textsIn)
      : [];
const theirs = new Set(textsIn([editor, library, workspace]));

test('every text is one of the original’s', () => {
  const source = readFileSync(
    new URL('../texts.blood', import.meta.url),
    'utf8'
  );
  const ours = source
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .flatMap((line) => line.match(/"(?:[^"\\]|\\.)*"/g) ?? []);
  const asTheirs = (text) => JSON.parse(text).replace(/\$(\w+)/g, '{$1}');
  assert.deepEqual(
    ours.map(asTheirs).filter((text) => !theirs.has(text)),
    []
  );
  assert.ok(ours.length > 150);
});
