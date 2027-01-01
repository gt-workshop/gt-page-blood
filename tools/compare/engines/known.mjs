// What is known to differ in one of these engines, and stays. A walk ends there, because the two go on from different places,
// and doesn't count as one that differs.
const isOnly = (difference, ...parts) =>
  difference.parts.every((part) => parts.includes(part));

const KNOWN = [
  {
    engine: 'webkit',
    about:
      'A new folder has the focus. Safari doesn’t focus a button that is clicked, so nothing has it in the original.',
    is: (difference, original, other) =>
      isOnly(difference, 'page', 'focus', 'picture') &&
      original.focus[0] === 'body' &&
      /> button\.folder\b/.test(other.focus[0]),
  },
];

/** Says what a difference is about if it's known. `captures` are those of both versions at that moment. */
export const known = (engine, difference, [original, other]) =>
  KNOWN.find(
    (one) =>
      one.engine === engine && one.is(difference, original.parts, other.parts)
  )?.about;
