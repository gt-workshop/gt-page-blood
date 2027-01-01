/** Throws when our view and the original don't have the same. */
export function same(what, ours, theirs) {
  const told = [ours, theirs].map((value) =>
    typeof value === 'string' ? value : JSON.stringify(value)
  );
  if (told[0] !== told[1])
    throw new Error(`${what}\n  ours     ${told[0]}\n  original ${told[1]}`);
}
