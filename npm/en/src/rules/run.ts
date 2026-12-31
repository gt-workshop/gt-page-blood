import type { Word } from '../segmenter.js';

/** Matchers also accept the immutable spans shared with grader plugins. */
export type RuleSentence = Readonly<{
  start: number;
  end: number;
  words: readonly Readonly<Word>[];
}>;

export interface RulePhrase {
  readonly type: 'filler' | 'complex' | 'negativeOrIndirect' | 'qualifier';
  readonly forms: readonly string[];
  readonly introductory: boolean;
}

/** The forms in one uninterrupted run, alongside the original sentence offsets. */
interface RuleRun {
  text: string;
  words: RuleSentence['words'];
  first: number;
  forms: string[];
  /** The dialect's phrases, indexed by first word. */
  table: Map<string, RulePhrase[]>;
  phrases?: (RulePhrase | undefined)[];
}

/** Report inclusive word indices in this run, optionally starting inside a token. */
type RuleDetector = (
  run: RuleRun,
  report: (first: number, last: number, startOffset?: number) => void
) => void;

export interface RuleDefinition<Kind extends string> {
  type: Kind;
  detect: RuleDetector;
}

type Match<Type extends string> = {
  type: Type;
  start: number;
  end: number;
};

export function defineRule<Kind extends string>(
  type: Kind,
  detect: RuleDetector
): RuleDefinition<Kind> {
  return Object.freeze({ type, detect });
}

// A quoted single word can name a literal. Quotes around a whole sentence
// leave its individual words eligible. Respect custom segmenter forms.
function isLiteral(text: string, { start, end, form }: Readonly<Word>) {
  const raw = text.slice(start, end);
  const left = text[start - 1];
  const right = text[end];
  return (
    (/[a-z][A-Z]/u.test(raw) ||
      (left === '_' && /\w/u.test(text.charAt(start - 2))) ||
      (right === '_' && /\w/u.test(text.charAt(end + 1))) ||
      (left === right && (left === "'" || left === '"' || left === '`')) ||
      (left === '‘' && right === '’') ||
      (left === '“' && right === '”')) &&
    raw.toLowerCase() === form
  );
}

export function runRules<Kind extends string>(
  text: string,
  { words }: RuleSentence,
  checks: readonly RuleDefinition<Kind>[],
  table: RuleRun['table']
) {
  const issues: Match<Kind>[] = [];
  // Punctuation can end a phrase but cannot join two unrelated words.
  for (let i = 0; i < words.length; ) {
    const first = i;
    let previous = words[i++]!;
    const forms = [previous.form];
    while (i < words.length) {
      const word = words[i]!;
      const gap = text.slice(previous.end, word.start);
      if (gap !== ' ' && /\S/.test(gap)) break;
      forms.push(word.form);
      previous = word;
      i++;
    }
    const run: RuleRun = { text, words, first, forms, table };
    for (const { type, detect } of checks) {
      detect(run, (start, end, offset) => {
        const head = words[first + start]!;
        const last = words[first + end]!;
        // An underscore can cut off either end of a multiword match.
        if (isLiteral(text, last) || (head !== last && isLiteral(text, head)))
          return;
        issues.push({
          type,
          start: offset ?? head.start,
          end: last.end,
        });
      });
    }
  }
  return issues.sort((a, b) => a.start - b.start || b.end - a.end);
}
