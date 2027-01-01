// The same for tables of Google's documents: every row, every cell and everything in them has to be in the same place.
import { test } from 'node:test';
import { compareAll } from './beside.mjs';

test('random tables', { timeout: 600_000 }, () => compareAll('tables'));
