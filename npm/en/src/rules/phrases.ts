import { ruleTerms } from './words.js';
import { defineRule, type RulePhrase } from './run.js';

type PhraseTable = Map<string, RulePhrase[]>;

function addRulePhrases(
  table: PhraseTable,
  type: RulePhrase['type'],
  list: string,
  introductory = false
): void {
  for (const item of list.split('|')) {
    const forms = item.trim().split(/\s+/);
    const first = forms[0]!;
    const bucket = table.get(first) ?? [];
    // Cached matches are shared with other detectors in the same run.
    bucket.push(
      Object.freeze({ type, forms: Object.freeze(forms), introductory })
    );
    bucket.sort((a, b) => b.forms.length - a.forms.length);
    table.set(first, bucket);
  }
}

const sharedPhrases: PhraseTable = new Map();

// These discourse markers have literal readings inside a clause.
addRulePhrases(
  sharedPhrases,
  'filler',
  'as a matter of fact | at the end of the day | to be honest',
  true
);

addRulePhrases(
  sharedPhrases,
  'filler',
  `
  the fact of the matter is | it goes without saying |
  needless to say | for what it's worth | to tell the truth |
  if you ask me | as you may know | as we all know | generally speaking |
  it is important to note that | it's important to note that | it should be noted that |
  it is worth noting that | it's worth noting that | it is interesting to note that |
  i would like to point out that | i just wanted to say that | i just want to say that |
  when all is said and done | in actual fact |
  basically | essentially | actually
`
);

addRulePhrases(
  sharedPhrases,
  'qualifier',
  `
  to some extent | to a certain extent | to some degree | in some respects |
  in my opinion | in my view | as far as i know | as far as i can tell |
  it seems that | it appears that | it would seem that | it would appear that |
  i suppose | i suspect | i guess | i would argue |
  a little bit | a bit of a | more or less | for the most part |
  perhaps | possibly | probably | maybe | arguably | apparently | presumably |
  seemingly | somewhat | supposedly | potentially | conceivably
`
);

addRulePhrases(
  sharedPhrases,
  'negativeOrIndirect',
  `
  not without | not unlike | not at all uncommon | not at all unusual |
  cannot help but | can't help but | could not help but | couldn't help but |
  do not hesitate to | don't hesitate to | no choice but to | no alternative but to |
  in the absence of |
  would it be possible to | would you be able to | i was wondering if |
  i was wondering whether | i wonder if you could | i would appreciate it if |
  it would be helpful if | if you would be so kind as to
`
);

// "The build fails to compile" and "systems unable to connect" report a
// failure. Only the negated forms are roundabout: "never fails to impress"
// means "always impresses".
addRulePhrases(
  sharedPhrases,
  'negativeOrIndirect',
  `
  never fail to | never fails to | never failed to | not fail to |
  do not fail to | does not fail to | did not fail to | will not fail to |
  don't fail to | doesn't fail to | didn't fail to | won't fail to |
  cannot fail to | can't fail to
`
);

addRulePhrases(
  sharedPhrases,
  'complex',
  `
  a large number of | a great deal of | at the present time | at this point in time |
  at this moment in time | at a later date | at such time as | until such time as |
  by means of | due to the fact that | owing to the fact that | for the reason that |
  despite the fact that | in spite of the fact that | in light of the fact that |
  in the event that | for the purpose of | for the purposes of | with the exception of |
  during the course of | in the course of | in the process of | in the vicinity of |
  in order to | in order for | in accordance with | in connection with | in excess of |
  in relation to | in regard to | with regard to | with regards to | with respect to |
  in lieu of | in close proximity to | in a timely manner | in a position to |
  on a regular basis | on a daily basis | on a weekly basis | prior to | subsequent to |
  has the ability to | have the ability to | had the ability to | is able to | are able to |
  was able to | were able to | make use of | makes use of | made use of | making use of |
  aforementioned | approximately | consequently | currently | furthermore | henceforth |
  heretofore | nevertheless | notwithstanding | numerous | previously | subsequently |
  sufficient | sufficiently | thereafter | commencement | termination
`
);

function addComplexVerbs(table: PhraseTable, verbs: Iterable<string>) {
  for (const verb of verbs) {
    const stem = verb.endsWith('e') ? verb.slice(0, -1) : verb;
    addRulePhrases(table, 'complex', `${verb}|${verb}s|${stem}ed|${stem}ing`);
  }
}
addComplexVerbs(
  sharedPhrases,
  ruleTerms(`
  ascertain commence demonstrate discontinue facilitate implement indicate
  initiate obtain participate procure purchase retain terminate
`)
);

/** Complex wording to flag in one dialect, in addition to the shared phrases. */
export interface DialectWording {
  /** Regular verbs in their base form. Inflected forms are added. */
  readonly complexVerbs?: readonly string[];
  readonly complexPhrases?: readonly string[];
}

export function createPhrases({
  complexVerbs = [],
  complexPhrases = [],
}: DialectWording = {}): PhraseTable {
  // Copy each list so one dialect cannot change another's.
  const table: PhraseTable = new Map(
    Array.from(sharedPhrases, ([first, list]) => [first, [...list]])
  );
  addComplexVerbs(table, complexVerbs);
  for (const phrase of complexPhrases) addRulePhrases(table, 'complex', phrase);
  return table;
}

const ruleGradable = ruleTerms(`
  bad beautiful big busy certain clear close cold common concerned confident dark
  difficult different disappointed easy excited expensive far fast few fine glad good
  great happy hard hot important interesting large late likely little long loud many
  much near nice obvious often old pleased poor proud quiet rare sad simple slow
  small soon strong sure surprised tired useful warm well wrong young
  best worst tall short true rich safe bright clever early
`);
export function isGradable(form: string): boolean {
  return ruleGradable.has(form);
}

// Resolve the longest phrases once. A disabled filler check must not turn
// "generally speaking" into an adverb finding, for example.
function findPhrases(forms: string[], table: PhraseTable) {
  const matches: (RulePhrase | undefined)[] = [];
  for (let i = 0; i < forms.length; i++) {
    const phrase = table
      .get(forms[i]!)
      ?.find(
        ({ forms: pattern, introductory }) =>
          (!introductory || i === 0) &&
          pattern.every((part, offset) => forms[i + offset] === part)
      );
    if (phrase) {
      matches[i] = phrase;
      i += phrase.forms.length - 1;
    }
  }
  return matches;
}

export function phraseDetector<
  Kind extends RulePhrase['type'] | 'intensifier' | 'adverb',
>(
  type: Kind,
  match?: (forms: string[], i: number) => number,
  accept?: (forms: string[], i: number) => boolean
) {
  return defineRule(type, (run, report) => {
    const { forms } = run;
    const phrases = (run.phrases ??= findPhrases(forms, run.table));
    for (let i = 0; i < forms.length; i++) {
      const phrase = phrases[i];
      if (phrase) {
        const end = i + phrase.forms.length - 1;
        if (phrase.type === type && (!accept || accept(forms, i)))
          report(i, end);
        i = end;
      } else if (match) {
        const end = match(forms, i);
        if (end >= 0) report(i, end);
      }
    }
  });
}
