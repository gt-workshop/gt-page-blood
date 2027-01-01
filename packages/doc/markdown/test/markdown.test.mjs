// All comparisons with the original, and of native code with what they found. They are one test file, so that the package
// is only built once.
await import('./documents.mjs');
await import('./edits.mjs');
const { natively } = await import('./ours.mjs');
natively();
