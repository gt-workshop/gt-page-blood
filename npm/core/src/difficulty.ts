import type { Difficulty, DifficultyOptions, SyncPlugin } from './contract.js';
import { errorMessage } from './errors.js';

type DifficultyPlugin = SyncPlugin<
  Record<Difficulty, null>,
  'sentence',
  'difficulty'
>;

export function classifyDifficulty(
  score: number,
  words: number,
  { hard, veryHard, minWords }: DifficultyOptions
): Difficulty | undefined {
  const rounded = Math.round(score);
  if (words < minWords || rounded < hard) return;
  return rounded >= veryHard ? 'veryHard' : 'hard';
}

/** Reject unusable thresholds before grading starts. */
export function validateDifficulty({
  hard,
  veryHard,
  minWords,
}: DifficultyOptions): DifficultyOptions {
  if (
    !Number.isInteger(hard) ||
    !Number.isInteger(veryHard) ||
    hard < 1 ||
    hard >= veryHard ||
    veryHard > 18
  )
    throw new RangeError(errorMessage('invalidThresholds'));
  if (!Number.isSafeInteger(minWords) || minWords < 1)
    throw new RangeError(errorMessage('invalidMinWords'));
  return { hard, veryHard, minWords };
}

/** Classify each sentence at most once using its rounded score. */
export function sentenceDifficulty(
  difficulty: DifficultyOptions
): DifficultyPlugin {
  const options = validateDifficulty(difficulty);
  return Object.freeze<DifficultyPlugin>({
    name: 'difficulty',
    scope: 'sentence',
    mode: 'sync',
    run({ sentence, range }) {
      const type = classifyDifficulty(
        sentence.score,
        sentence.words.length,
        options
      );
      return type ? [{ type, range }] : [];
    },
  });
}
