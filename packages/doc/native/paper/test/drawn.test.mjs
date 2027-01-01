// Random documents with everything that GT Page has, laid out by Chrome in the original and by ours: every block and every
// line of text has to be in the same place.
import { test } from 'node:test';
import { compareAll } from './beside.mjs';

test('random documents', { timeout: 600_000 }, () => compareAll('random'));
