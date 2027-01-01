// Lets Node find words as Chrome and Electron do, which change two of ICU's rules: a full stop ends a word unless it is in a
// number, and a colon always does. Import it where a program that asks `Intl.Segmenter` runs in Node beside a native one.
// Words in Lao and Khmer still are others, because Chromium has shorter lists of those.
const ENDS =
  /[:\ufe55\uff1a]|(?<!\p{Nd}[\p{M}\p{Cf}]*)[.\uff0e]|[.\uff0e](?![\p{M}\p{Cf}]*\p{Nd})/gu;
const { segment } = Intl.Segmenter.prototype;

Intl.Segmenter.prototype.segment = function (input) {
  const text = `${input}`;
  if (this.resolvedOptions().granularity !== 'word')
    return segment.call(this, text);
  const all = segment.call(this, text.replace(ENDS, '!'));
  const real = (one) =>
    one && {
      ...one,
      segment: text.slice(one.index, one.index + one.segment.length),
      input: text,
    };
  return {
    containing: (i) => real(all.containing(i)),
    *[Symbol.iterator]() {
      for (const one of all) yield real(one);
    },
  };
};
