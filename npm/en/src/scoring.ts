import type { Word } from './segmenter.js';
import { clauseLoad } from './syntax.js';
import { createSpecialistTerms } from './terminology.js';
import type { DialectTerms } from './vocabulary.js';
import { vowelEffort } from './vowels.js';

/** English adjustments to word length costs and sentence difficulty. */
export const scoreAdjustments = (
  text: string,
  words: readonly Readonly<Word>[],
  technical: readonly boolean[]
) => {
  return {
    // Specialist knowledge adds a prerequisite once per sentence.
    sentenceCost: clauseLoad(text, words) + (technical.includes(true) ? 2 : 0),
    /** The index must identify a word in this sentence. */
    wordCost(index: number, lengthCost: number) {
      const cost = lengthCost + vowelEffort(words[index]!.form);
      return technical[index] ? Math.max(2.5, cost) : cost;
    },
  };
};

type ScoreAdjustments = ReturnType<typeof scoreAdjustments>;

function wordEffort(
  form: string,
  index: number,
  adjustments: ScoreAdjustments
): number {
  // Plain lowercase words already have one letter per code unit.
  let letters = form.length;
  if (!/^[a-z]+$/.test(form)) {
    if (/^(?:https?:\/\/|www\.)|@/u.test(form)) return 1;
    letters = form.normalize('NFD').match(/\p{L}/gu)?.length ?? 0;
    if (!letters) return 0.25;
  }
  const length = 0.18 * Math.min(7, Math.max(0, letters - 4));
  return adjustments.wordCost(index, length);
}

// Spell out the signature so libraries that extend English can emit their
// declarations without naming a private module.
export function createSentenceGrade(
  dialect?: DialectTerms
): (
  sentence: { readonly words: readonly Readonly<Word>[] },
  text: string
) => number {
  const specialistTerms = createSpecialistTerms(dialect);
  // Keep full precision until the final word-weighted document average.
  return ({ words }, text) => {
    const adjustments = scoreAdjustments(
      text,
      words,
      specialistTerms(text, words)
    );
    let effort = 0;
    let squaredEffort = 0;
    for (let i = 0; i < words.length; i++) {
      const cost = wordEffort(words[i]!.form, i, adjustments);
      effort += cost;
      squaredEffort += cost * cost;
    }

    // Two virtual words of average effort temper very short samples.
    // Blend the mean with the root mean square. A single difficult term
    // still matters when the other words in a sentence are short.
    const mean = (effort + 0.6) / (words.length + 2);
    const rms = Math.sqrt((squaredEffort + 0.18) / (words.length + 2));
    const lexical = 4 * mean + 1.5 * rms;
    const load = Math.max(0, words.length - 3);
    const length = 0.31 * Math.min(24, load) + 0.15 * Math.max(0, load - 24);
    return Math.min(18, 1 + lexical + length + adjustments.sentenceCost);
  };
}
