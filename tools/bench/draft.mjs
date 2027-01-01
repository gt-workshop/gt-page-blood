// The text that every version is measured with.

/** A thousand words, in which some sentences have something to improve. */
export const PROSE = Array.from({ length: 100 }, (_, i) =>
  i % 10 === 0
    ? 'The report was reviewed in full by the committee. We wrote.'
    : `The team recorded sample ${100000 + i} before the next morning meeting.`
).join(' ');
/** Its last letter completes another passive, so that an answer about the text before it doesn't count. */
export const EDIT = ' The same paragraph was later revised';
