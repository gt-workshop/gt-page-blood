// All comparisons with the original, and of native code with what they found. They are one test file, so that the package
// is only built once.
import { seed } from '../../../markdown/test/random.mjs';
console.log(`SEED=${seed}`);
await import('./documents.mjs');
await import('./edits.mjs');
const { natively } = await import('./ours.mjs');
natively();
