// Random documents as Google Docs has them, laid out by Chrome in the original and by ours: with suggestions, chips, pictures
// and tables, and with the lines and ends of lines that only Google makes.
import { test } from 'node:test';
import { compareAll } from './beside.mjs';
import { googleDocument } from './google.mjs';

test('random documents of Google Docs', { timeout: 600_000 }, () =>
  compareAll(googleDocument)
);
