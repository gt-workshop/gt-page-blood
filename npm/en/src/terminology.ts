import { subjectTerms, type DialectTerms } from './vocabulary.js';
import { looksFinite } from './syntax.js';
import type { Word } from './segmenter.js';

// A term can have multiple senses. Keep evidence local to each subject.
interface TermSense {
  field: number;
  role: 'context' | 'ambiguous' | 'specialist';
}

type TermIndex = ReadonlyMap<string, readonly TermSense[]>;

function indexTerms(dialect?: DialectTerms): TermIndex {
  const index = new Map<string, TermSense[]>();
  for (const [field, vocabulary] of subjectTerms(dialect).entries()) {
    for (const role of ['context', 'ambiguous', 'specialist'] as const) {
      for (const form of vocabulary[role]) {
        const senses = index.get(form) ?? [];
        senses.push({ field, role });
        index.set(form, senses);
      }
    }
  }
  return index;
}

function termLemma(termIndex: TermIndex, form: string) {
  if (
    form.length < 4 ||
    !form.endsWith('s') ||
    form.endsWith('ss') ||
    termIndex.has(form)
  )
    return form;
  if (form.endsWith('ies') && termIndex.has(form.slice(0, -3) + 'y'))
    return form.slice(0, -3) + 'y';
  // Only strip both letters after a stem that takes -es. Otherwise
  // "writes" and "tortes" would inherit the legal senses of writ and tort.
  if (/(?:[sxzo]|ch|sh)es$/u.test(form) && termIndex.has(form.slice(0, -2)))
    return form.slice(0, -2);
  return form.slice(0, -1);
}

// A known noun modified by a subject word can supply a topic even
// when written closed, as in "sailboat" or "football". Require two
// independently recognized roots. Only the modifier supplies the field.
function compoundContext(termIndex: TermIndex, form: string) {
  if (form.length < 6 || form.length > 24) return;
  for (let split = 3; split <= form.length - 3; split++) {
    const left = termIndex.get(form.slice(0, split));
    if (!left) continue;
    const right = termIndex.get(form.slice(split));
    if (!right?.some((s) => s.role === 'context')) continue;
    const cues = left.filter((s) => s.role === 'context');
    if (cues.length) return cues;
  }
}

function wordSenses(termIndex: TermIndex, base: string) {
  const exact = termIndex.get(base);
  if (exact || base.length < 5) return exact;
  // Preserve an already technical root in derivatives such as isotope →
  // isotopic. Do not promote everyday roots merely because of an ending.
  const root = base.replace(/(?:ic|ical|al|ous|ism|ist)$/u, '');
  if (root !== base && root.length >= 3) {
    const technical = (
      termIndex.get(root) ?? termIndex.get(root + 'e')
    )?.filter((s) => s.role === 'specialist');
    if (technical?.length) return technical;
  }
  // Derived occupations and actions provide context, never direct evidence
  // that the inflected word itself requires specialist knowledge.
  const stem = base.replace(/(?:er|ing|ed)$/u, '');
  if (stem !== base) {
    const senses = termIndex.get(stem) ?? termIndex.get(stem + 'e');
    if (senses) return senses.filter((s) => s.role === 'context');
  }
  return compoundContext(termIndex, base);
}

// Productive scientific word parts also cover unfamiliar compounds that
// are not listed as whole terms. Require a diagnostic ending or two roots,
// so that common words with a single Greek or Latin root stay unmarked.
const specialistEnding =
  /^\p{L}{3,}(?:ectomy|otomy|itis|osis|emia|pathy|plasia|trophy|cyte|zyme|genesis|lysis|lytic|phyte|phyll|dromous|morphic|tropic|troph|metric|ometry|scopy|morphism)s?$/u;
const classicalCompound =
  /^(?:aero|allo|ana|angio|anthro|astro|bio|cardio|chemo|chromo|cyto|derma|dia|electro|endo|epi|exo|geo|hemi|hetero|homo|hydro|hyper|hypo|iso|macro|micro|mono|morpho|multi|neuro|ortho|osteo|para|penta|poly|proto|pseudo|psycho|thermo|tri|zoo)(?:\p{L}{0,12})(?:meter|gram|morph|phor|phone|sphere|scope|type|gen|lysis|logist|phile|phobe|stat|phic|gonal|gon|cline|taxis|toxic|toxin|trope|troph|plasm|ploid|somal|derm|dermal)s?$/u;

// A compound or a coordination can put two ambiguous terms in
// parallel, even when the subject is never named explicitly.
const pairedTerms =
  /^\s+$|\s(?:and|or|versus|vs\.?)\s+(?:(?:a|an|the|its|their|our|my|your)\s+)?$/iu;

// Prefer local software names over a broader subject cue. A hospital
// can use a formatting library, and an editor can work with code.
const softwareNoun =
  /^(?:library|libraries|parser|plugin|compiler|syntax|api|messageformat|formatter|locale|unicode|collation|plural|transliteration)$/u;
const codeNoun =
  /^(?:code|codebase|config|developers?|files?|modules?|packages?|projects?|types)$/u;

// These nouns show that "the ICU" is a modifier instead of a place. They
// also occur in hospitals, so nearby clinical terms still count.
const icuResource =
  /^(?:bindings?|builds?|bundles?|classes|code|data|docs|documentation|files?|functions?|guide|implementation|manual|modules?|packages?|patterns?|project|releases?|repo|repository|rules?|site|source|spec|tables?|versions?|website|wrapper)$/u;
const icuCare = /^(?:beds?|staff|stays?|visits?)$/u;
const icuPlace = /^(?:in|into|to|from|outside|left|leave|leaves|leaving)$/u;
// A bare "the ICU" ends before a function word or an auxiliary verb.
const phraseEnd =
  /^(?:after|and|at|because|before|but|for|had|has|is|on|or|was|when|where|while|will|with)$/u;

const determiner =
  /^(?:a|an|the|this|that|his|her|its|my|our|their|your|each|every|one)$/u;

// Verbs between "this" or "that" and the name of a language.
const takesCode =
  /^(?:\p{L}+[^s]s|can|could|may|might|must|should|will|would|(?:need|require|support|use|used|want)(?:ed)?|made|ran|wrote)$/u;

/** The next word in the same phrase, or undefined after punctuation. */
function nextInPhrase(
  text: string,
  words: readonly Readonly<Word>[],
  i: number
) {
  const next = words[i + 1];
  return next && /^[\s-]+$/u.test(text.slice(words[i]!.end, next.start))
    ? next.form
    : undefined;
}

// A manuscript is countable: "the typescript" or "her final typescript".
// The language takes no article: "write typescript".
function countedTypescript(words: readonly Readonly<Word>[], i: number) {
  if (words[i]!.form === 'typescripts') return true;
  const previous = words[i - 1]?.form ?? '';
  const earlier = words[i - 2]?.form ?? '';
  return (
    determiner.test(previous) ||
    previous.endsWith("'s") ||
    // "This uses typescript" has a pronoun, but "this revised typescript"
    // has a determiner.
    (determiner.test(earlier) &&
      !(/^(?:this|that)$/u.test(earlier) && takesCode.test(previous))) ||
    earlier.endsWith("'s")
  );
}

function hospitalUnit(
  text: string,
  words: readonly Readonly<Word>[],
  i: number
) {
  const next = nextInPhrase(text, words, i);
  if (next && icuCare.test(next)) return true;
  if (
    !/^(?:the|an)$/u.test(words[i - 1]?.form ?? '') ||
    (next && icuResource.test(next))
  )
    return false;
  return (
    icuPlace.test(words[i - 2]?.form ?? '') || !next || phraseEnd.test(next)
  );
}

function softwareName(
  text: string,
  words: readonly Readonly<Word>[],
  i: number,
  base: string
) {
  const { start, end } = words[i]!;
  if (
    base === 'typescript' &&
    /[a-z][\u00ad\u2060]*[A-Z]/u.test(text.slice(start, end))
  )
    return true;
  const next = nextInPhrase(text, words, i);
  if (next && softwareNoun.test(next)) return true;
  if (base === 'typescript')
    return (next && codeNoun.test(next)) || !countedTypescript(words, i);
  if (!next) return false;
  return (
    /^(?:message|to|for)$/u.test(next) &&
    /^(?:format|formatting|dates|localization|translations)$/u.test(
      words[i + 2]?.form ?? ''
    )
  );
}

// Punctuation inside opaque text, such as inline code, says nothing about
// the sentence around it.
function textBetween(
  text: string,
  words: readonly Readonly<Word>[],
  first: number,
  last: number
) {
  let result = '';
  let from = words[first]!.end;
  for (let i = first + 1; i < last; i++) {
    const { form, start, end, opaque } = words[i]!;
    if (!opaque) continue;
    result += text.slice(from, start) + form;
    from = end;
  }
  return result + text.slice(from, words[last]!.start);
}

// Look for a second *distinct* signal from the same subject. Topic words
// such as "music" are evidence only and carry no extra cost themselves.
export function createSpecialistTerms(dialect?: DialectTerms) {
  const termIndex = indexTerms(dialect);
  return (text: string, words: readonly Readonly<Word>[]): boolean[] => {
    const bases = words.map(({ form }) =>
      termLemma(termIndex, form.endsWith("'s") ? form.slice(0, -2) : form)
    );
    const senses = bases.map((base, i) =>
      (base === 'typescript' || base === 'icu') &&
      softwareName(text, words, i, base)
        ? undefined
        : wordSenses(termIndex, base)
    );
    return words.map(({ form }, i) => {
      const entries = senses[i];
      if (!entries) {
        return (
          form.length >= 7 &&
          (specialistEnding.test(form) || classicalCompound.test(form))
        );
      }
      // The phrase alone can identify a hospital unit.
      if (bases[i] === 'icu' && hospitalUnit(text, words, i)) return true;
      for (const { field, role } of entries) {
        if (role === 'specialist') return true;
        if (role === 'context') continue;
        const first = Math.max(0, i - 6);
        const last = Math.min(words.length - 1, i + 6);
        for (let j = first; j <= last; j++) {
          const other = senses[j];
          if (!other || other === entries || words[j]!.form === form) continue;
          for (const cue of other) {
            if (cue.field !== field) continue;
            const between = textBetween(
              text,
              words,
              Math.min(i, j),
              Math.max(i, j)
            );
            if (/[,;:!?—]/u.test(between)) continue;
            if (cue.role !== 'ambiguous') return true;
            if (!pairedTerms.test(between)) continue;
            // A second subject with its own verb starts another clause.
            const after = words[Math.max(i, j) + 1];
            if (Math.abs(i - j) === 1 || !after || !looksFinite(after.form))
              return true;
          }
        }
      }
      return false;
    });
  };
}
