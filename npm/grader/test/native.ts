import { defineSegmenter } from '@gt-grader/core';

/**
 * Splits text by the platform's own rules, for languages in these tests that
 * bring no segmenter. The packages only have one for English.
 */
export const native = defineSegmenter(function* (text, locale) {
  const sentences = new Intl.Segmenter(locale, { granularity: 'sentence' });
  const words = new Intl.Segmenter(locale, { granularity: 'word' });
  for (const line of text.matchAll(/[^\r\n\v\f\u0085\u2028\u2029]+/gu)) {
    for (const { segment, index } of sentences.segment(line[0])) {
      const from = line.index + index;
      const tokens = Array.from(words.segment(segment)).filter(
        (token) => token.isWordLike
      );
      if (tokens.length)
        yield {
          start: from + segment.search(/\S/u),
          end: from + segment.trimEnd().length,
          words: tokens.map((token) => ({
            start: from + token.index,
            end: from + token.index + token.segment.length,
          })),
        };
    }
  }
});
