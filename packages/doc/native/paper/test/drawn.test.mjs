// Random documents with everything that GT Page has, laid out by Chrome in the original and by ours: every block, every
// line of text and the controls of every component have to be in the same place. Chrome says how large the controls are.
import { test } from 'node:test';
import { compareAll } from './beside.mjs';

test('random documents', { timeout: 600_000 }, () => compareAll('random'));
