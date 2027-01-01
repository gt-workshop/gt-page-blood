/** Fails when two texts differ, and shows them with what they were made from. */
export function equal(ours, expected, from) {
  if (ours === expected) return;
  const shown = typeof from === 'string' ? from : JSON.stringify(from);
  throw new Error(
    `\n  from     ${shown}\n  ours     ${ours}\n  original ${expected}`
  );
}
