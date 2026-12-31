import type { Word } from './segmenter.js';

const subordinators = new Set(
  'although because if unless until whereas while whilst whenever when though whether which whose who whom'.split(
    ' '
  )
);
const coordinators = new Set('and but or yet so nor for'.split(' '));

const nounIntroducers = new Set(
  'a an the his her their its my our your this that those these'.split(' ')
);
const subjectPronouns = new Set('i you he she it they we'.split(' '));
const subjectStarters = new Set([...nounIntroducers, ...subjectPronouns]);
const finiteVerbs = new Set(
  'is are was were has have had did does can could will would shall should may might must took made said sent saw ran wrote found told read put got left lost gave lent built kept bought sold chose won held knew met brought broke ate sang heard felt drew thought spoke wore taught caught'.split(
    ' '
  )
);

export function looksFinite(form: string): boolean {
  return finiteVerbs.has(form) || /^\p{L}{3,}(?:ed|s)$/u.test(form);
}

// A relative clause can omit “that”. Look for two adjacent noun phrases
// and separate predicates, as in “the book my friend lent disappeared”.
// Bound the search and never bridge punctuation or a coordinating conjunction.
function embeddedSubject(
  text: string,
  words: readonly Readonly<Word>[],
  i: number
): boolean {
  const introducer = words[i - 2]!;
  if (
    !nounIntroducers.has(introducer.form) ||
    !/^\s+$/u.test(text.slice(introducer.end, words[i - 1]!.start))
  )
    return false;
  const subject = words[i]!.form;
  if (subject === 'that') return false;
  const predicate = i + (subjectPronouns.has(subject) ? 1 : 2);
  if (predicate + 1 >= words.length || !looksFinite(words[predicate]!.form))
    return false;
  for (let j = i; j <= Math.min(predicate + 3, words.length - 1); j++) {
    const word = words[j]!;
    if (
      coordinators.has(word.form) ||
      !/^\s+$/u.test(text.slice(words[j - 1]!.end, word.start))
    )
      return false;
    if (j > predicate && looksFinite(word.form)) return true;
  }
  return false;
}

export function clauseLoad(
  text: string,
  words: readonly Readonly<Word>[]
): number {
  let clauses = 0;
  let lastCue = -2;
  for (let i = 2; i + 2 < words.length && clauses < 4; i++) {
    // Allow two words on either side and count adjacent cues just once.
    if (i === lastCue + 1) continue;
    const word = words[i]!;
    const gap = text.slice(words[i - 1]!.end, word.start);
    if (subjectStarters.has(word.form) && embeddedSubject(text, words, i)) {
      // The reader must hold the outer subject until the inner clause ends.
      clauses += 2;
      lastCue = i;
    } else if (
      subordinators.has(word.form) ||
      // A fresh subject after “that” suggests an embedded clause.
      (word.form === 'that' && subjectStarters.has(words[i + 1]!.form)) ||
      /[;:—(]/u.test(gap) ||
      (gap.includes(',') && coordinators.has(word.form))
    ) {
      clauses++;
      lastCue = i;
    }
  }

  return Math.min(4, clauses);
}
