// What is known to differ in one of these engines, and stays. A walk ends there, because the two go on from different places,
// and doesn't count as one that differs.
const KNOWN = [
  {
    engine: 'webkit',
    about:
      'A new folder has the focus. Safari doesn’t focus a button that is clicked, so nothing has it in the original.',
    parts: ['page', 'focus', 'picture'],
    is: (original, other) =>
      original.focus[0] === 'body' && /> button\.folder\b/.test(other.focus[0]),
  },
  {
    engine: 'webkit',
    about:
      'The cursor is in a blank version that has come back, as in every blank document. In Safari the original misses it.',
    parts: ['page', 'focus', 'selection'],
    is: (original, other, step) =>
      /"Restore"|Enter|Space/.test(step) &&
      original.focus[0] === 'body' &&
      other.selection.at(-1) === 'caret in an empty line',
  },
];

/** Says what a difference is about if it's known. `captures` are those of both versions at that moment. */
export const known = (engine, difference, [original, other]) =>
  KNOWN.find(
    (one) =>
      one.engine === engine &&
      difference.parts.every((part) => one.parts.includes(part)) &&
      one.is(original.parts, other.parts, original.name)
  )?.about;
