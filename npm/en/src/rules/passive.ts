import {
  ruleTerms,
  ruleModal,
  ruleAdjuncts,
  ruleAdverb,
  ruleDeterminers,
  rulePronouns,
  ruleGet,
  ruleBe,
} from './words.js';
import { defineRule } from './run.js';

const ruleHave = ruleTerms(
  "have has had having haven't hasn't hadn't i've you've we've they've he'd she'd i'd we'd they'd you'd"
);
const ruleAuxiliaries = new Set([
  ...ruleModal,
  ...ruleHave,
  ...ruleBe,
  ...ruleGet,
]);
const ruleObjects = ruleTerms('me him her us them you it');
const ruleIntervening = ruleTerms(
  'not yet ever just now also even again once twice well only first last long here there very quite too all both each then later neither most likely'
);
const ruleParticiples = ruleTerms(`
  axed beaten begun bent bet bid bitten blown born borne bought bound bred broken
  brought built burnt burst cast caught chosen cut dealt done drawn driven drunk dug
  eaten fed felt flung flown fought found forbidden forgotten forgiven frozen given grown
  hung heard held hidden hit hurt kept known laid led left lent let lit lost made
  meant met mistaken overcome overridden overwritten paid put read rebuilt redone rethrown rewritten ridden rung run
  rate-limited said seen sent set sewn shaken shot shown shut slain sold sought sung sunk spoken
  learnt spelt spilt spoilt dreamt
  spent split spun spread stolen struck stuck sued swept taken taught thought thrown tied told torn understood
  undone upset used owed dyed iced worn won wound woven written withdrawn withheld
`);
const ruleNotParticiples = ruleTerms(`
  bleed crooked greed hundred indeed naked proceed
  reed rugged sacred seed speed succeed tired wicked
`);
const ruleStates = ruleTerms(`
  advanced aged amazed amused annoyed ashamed astonished bearded bored closed committed complicated concerned
  confused crowded delighted depressed disappointed done dressed educated embarrassed engaged
  drunk excited exhausted experienced finished flawed frightened frustrated gifted interested irritated known
  limited malformed married mixed needed opinionated outdated overrated pleased prepared qualified related relieved retired satisfied scared
  puzzled underrated shocked skilled startled striped stuck surprised talented terrified thrilled upset worried
`);

// Negative participles and descriptions of appearance or temperament are
// often adjectives. Allow for reversible actions such as unpacking a box.
function ruleState(word: string): boolean {
  return (
    ruleStates.has(word) ||
    /^.{2,}(?:hearted|minded|tempered|haired|skinned|legged)$/u.test(word) ||
    (/^un.+ed$/u.test(word) &&
      !/^un(?:block|box|button|cover|der|fasten|fold|hook|ifi|install|it|latch|load|lock|mask|mute|pack|plug|roll|seal|ti|veil|wrap|zip)/u.test(
        word
      ))
  );
}

// "By design" and "by default" describe a state. They name no agent.
function namesAgent(forms: string[], by: number): boolean {
  return (
    forms[by] === 'by' && !/^(?:default|design)$/u.test(forms[by + 1] ?? '')
  );
}

// These pairs describe a purpose, basis or expectation ("is meant to last").
function describesRelation(word: string, next: string): boolean {
  switch (word) {
    case 'based':
      return next === 'on' || next === 'in';
    case 'designed':
    case 'intended':
    case 'meant':
      return next === 'to' || next === 'for';
    case 'expected':
    case 'supposed':
      return next === 'to';
    default:
      return false;
  }
}

// Look for a noun modified by the participle, as in "get printed tickets"
// or "these are required fields". Allow passives with a second object
// ("got sent tickets") or a following adjunct ("got printed as ...").
function modifiesNoun(word: string, next: string): boolean {
  return (
    /(?:s|[ae]nce|ment|ness|[st]ion|ity)$/u.test(next) &&
    !ruleAdjuncts.has(next) &&
    !ruleAuxiliaries.has(next) &&
    !ruleAdverb(next) &&
    !/^(?:once|unless|this|as-is|seconds|minutes|hours|days|weeks|months|years)$/u.test(
      next
    ) &&
    !/^(?:given|offered|paid|sent|shown|taught|told)$/u.test(word)
  );
}

// A linking verb can serve both a description and a following passive.
// Require a complement to avoid unrelated active past verbs.
function sharedPredicate(forms: string[], start: number): number {
  const description = forms[start]!;
  const noun = ruleDeterminers.has(description);
  if (
    !noun &&
    !/(?:^on|^off|^missing|valid|able|ible|ous|ive|less|ful|correct|complete|ic)$/u.test(
      description
    )
  )
    return start;
  for (let k = start + 1; k <= start + 5 && k + 1 < forms.length; k++) {
    if (ruleAuxiliaries.has(forms[k]!)) break;
    if (forms[k] !== 'or' && forms[k] !== 'and') continue;
    if (noun) {
      // A single participle following a noun can instead be an active verb.
      if (ruleAdverb(forms[k + 1]!) && /^(?:as|by)$/u.test(forms[k + 3] ?? ''))
        return k + 1;
    } else if (
      forms[k + 2] === 'by' ||
      ((k > start + 1 || description === 'missing') &&
        /^(?:for|in|inside|into|with|as|on)$/u.test(forms[k + 2] ?? ''))
    )
      return k + 1;
    break;
  }
  return start;
}

function skipModifiers(forms: string[], j: number): number {
  while (j < forms.length) {
    const modifier = forms[j]!;
    if (modifier === 'no' && forms[j + 1] === 'longer') {
      j += 2;
      continue;
    }
    if (!ruleIntervening.has(modifier) && !ruleAdverb(modifier)) break;
    j++;
    // A pair of coordinated adverbs may interrupt a passive verb group.
    if (
      (forms[j] === 'and' || forms[j] === 'but') &&
      ruleAdverb(modifier) &&
      ruleAdverb(forms[j + 1] ?? '')
    )
      j++;
  }
  return j;
}

// Consume a verb group from left to right. Require be/get after a perfect
// auxiliary so that "has written" stays active and "has been written" does not.
function rulePassiveEnd(forms: string[], i: number, question: boolean): number {
  const head = forms[i]!;
  const modal = ruleModal.has(head);
  let j = modal ? skipModifiers(forms, i + 1) : i;
  const auxiliary = forms[j];
  if (!auxiliary) return -1;
  const perfect = ruleHave.has(auxiliary) || auxiliary.endsWith("'ve");
  if (perfect) {
    j = skipModifiers(forms, j + 1);
    if (forms[j] !== 'been' && forms[j] !== 'gotten') return -1;
  } else if (
    modal &&
    forms[j] !== 'be' &&
    forms[j] !== 'get' &&
    !(head.endsWith("'d") && forms[j] === 'been')
  )
    return -1;
  const short = head.endsWith("'s");
  const verb = forms[j];
  if (!verb || (!ruleBe.has(verb) && !ruleGet.has(verb) && !short)) return -1;
  j = skipModifiers(forms, j + 1);
  // A noun's possessive ending is ambiguous unless an auxiliary follows.
  const contracted = short && forms[j] !== 'been' && forms[j] !== 'being';
  if (contracted && !ruleBe.has(head)) return -1;
  if (forms[j] === 'been' && short) {
    j = skipModifiers(forms, j + 1);
  }
  const progressive = head === 'being' || forms[j] === 'being';
  const usesGet = ruleGet.has(verb) || forms[j] === 'getting';
  if (forms[j] === 'being' || forms[j] === 'getting') {
    j = skipModifiers(forms, j + 1);
  }
  // In a question the subject may separate an auxiliary and its predicate.
  // Stop at a preposition or the next clause ("How are records used in ...?").
  if (question && /^(?:is|are|was|were)$/u.test(head)) {
    j = i + 2;
    while (j + 1 < forms.length && !ruleAdjuncts.has(forms[j + 1]!)) {
      const part = forms[j++]!;
      if (
        rulePronouns.has(part) ||
        (ruleAuxiliaries.has(part) && part !== 'being')
      )
        return -1;
    }
  }
  // A space, like a hyphen, may separate the parts of a technical verb.
  if (
    (forms[j] === 'rate' && forms[j + 1] === 'limited') ||
    (forms[j + 1] === 'hashed' && /^(?:sha-?\d+|md\d+)$/u.test(forms[j]!))
  )
    j++;
  if (j + 2 < forms.length && ruleBe.has(verb)) {
    const predicate = sharedPredicate(forms, j);
    if (predicate !== j) j = skipModifiers(forms, predicate);
  }
  const word = forms[j];
  if (!word || ruleNotParticiples.has(word)) return -1;
  const next = forms[j + 1];
  // A mass noun can head a predicate noun phrase ("is structured data").
  if (
    word === 'structured' &&
    next &&
    /^(?:data|metadata|content|text|markup|information)$/u.test(next)
  )
    return -1;
  // A following object favors "she has written the report" over "she is written".
  if (
    contracted &&
    next &&
    (ruleDeterminers.has(next) || ruleObjects.has(next))
  )
    return -1;
  if (word === 'used' && next === 'to') {
    const object = forms[j + 2];
    if (
      object &&
      (/^.{2,}ing$/u.test(object) ||
        ruleDeterminers.has(object) ||
        ruleObjects.has(object))
    )
      return -1;
  }
  // Limit compound verbs to productive prefixes and operations such as
  // "type-checked". Splitting every compound also admits "well-read".
  const compound = word.includes('-');
  const base = compound ? word.replace(/^(?:re|pre|auto|de|mis)-/u, '') : word;
  if (
    !ruleParticiples.has(base) &&
    !/^(?:\p{L}\p{M}*){3,}ed$/u.test(base) &&
    !(
      compound &&
      /^(?!well-|ill-)[\p{L}\p{N}]+-(?:encoded|decoded|formatted|checked|parsed|hosted|tripped|padded|shaken)$/u.test(
        base
      )
    )
  )
    return -1;
  // In "as are translated page titles", the auxiliary precedes its subject.
  if (
    forms[i - 1] === 'as' &&
    ruleBe.has(head) &&
    next &&
    !ruleAdjuncts.has(next) &&
    (modifiesNoun(base, next) || modifiesNoun(base, forms[j + 2] ?? ''))
  )
    return -1;
  const subject = forms[i - 1] ?? '';
  if (
    next &&
    (usesGet ||
      (!progressive &&
        /^(?:required|recommended|preferred|suggested|colou?red|threaded|generated)$/u.test(
          base
        ))) &&
    modifiesNoun(base, next)
  )
    return -1;
  // "Get started" means "begin" unless an agent is named. "Get started by
  // installing the package" gives a method, not an agent.
  if (
    usesGet &&
    word === 'started' &&
    (next !== 'by' || /^.{2,}ing$/u.test(forms[j + 2] ?? ''))
  )
    return -1;
  // In a status comparison, "found" can be a label. A search location,
  // an agent, or explicit negation instead suggests an action.
  if (
    word === 'found' &&
    j === i + 1 &&
    (head === 'is' || head === 'are') &&
    ((subject === 'status' &&
      forms[i - 2] !== 'no' &&
      (!next || next === 'for' || next === 'or')) ||
      (forms[0] === 'only' &&
        !next &&
        /^(?:completed|pending|failed)$/u.test(forms[i - 2] ?? '')))
  )
    return -1;
  // "All we did was run the tests" has no subject for a passive.
  if (
    ruleBe.has(head) &&
    /^(?:do|does|did)$/u.test(subject) &&
    /^(?:cut|hit|put|read|run|set|shut|split|spread)$/u.test(word) &&
    next !== 'by'
  )
    return -1;
  if (progressive || namesAgent(forms, j + 1)) return j;
  if (
    describesRelation(word, next ?? '') ||
    // "Could not be located" describes a search rather than a place.
    (word === 'located' && !modal) ||
    (word === 'expected' && /^(?:this|that)$/u.test(subject))
  )
    return -1;
  if (forms[j - 1] === 'very' || (word === 'determined' && next === 'to'))
    return -1;
  if (ruleState(word)) {
    // Some participles describe actions with an instrument, time or object.
    if (
      (word === 'committed' &&
        ((head === 'be' && next === 'in') ||
          /^(?:files?|changes?|edits?|code|json|xml|patch(?:es)?)$/u.test(
            subject
          ))) ||
      (word === 'prepared' && (next === 'before' || next === 'during')) ||
      (word === 'mixed' && next === 'with') ||
      (word === 'done' &&
        next === 'with' &&
        /^(?:this|that|it|work|task|job)$/u.test(subject)) ||
      (word === 'limited' && forms[j - 1] === 'rate') ||
      (word === 'confused' &&
        usesGet &&
        /^(?:two|three|terms|names|words|concepts|labels|identifiers)$/u.test(
          subject
        ))
    )
      return j;
    return -1;
  }
  return j;
}

export const passive = defineRule(
  'passive',
  ({ text, words, forms, first }, report) => {
    // A list of properties or a parenthesis can separate the last predicate
    // from its linking verb. Highlight just that predicate after the comma.
    const negated = forms[0] === 'not';
    if (
      first >= 3 &&
      forms.length >= 2 &&
      (negated ||
        (forms[0] === 'and' &&
          ruleAdverb(forms[1]!) &&
          !ruleDeterminers.has(forms[3] ?? ''))) &&
      text.slice(words[first - 1]!.end, words[first]!.start).includes(',')
    ) {
      for (let k = first - 2; k >= Math.max(0, first - 10); k--) {
        const form = words[k]!.form;
        if (!ruleBe.has(form)) continue;
        if (
          negated
            ? ruleDeterminers.has(words[k + 1]!.form)
            : k === first - 3 &&
              !ruleAdjuncts.has(words[k + 1]!.form) &&
              !words[k + 1]!.form.endsWith('ed')
        ) {
          const start = negated ? 0 : 1;
          const end = rulePassiveEnd(
            [form, ...forms.slice(start, start + 4)],
            0,
            false
          );
          if (end === 2) report(start, start + 1);
        }
        break;
      }
    }
    for (let i = 0; i + 1 < forms.length; i++) {
      const form = forms[i]!;
      // Contracted auxiliaries can follow a subject outside the word lists.
      if (!ruleAuxiliaries.has(form) && !form.includes("'")) continue;
      const end = rulePassiveEnd(
        forms,
        i,
        (first + i === 0 || forms[i - 1] === 'how') &&
          text[words[words.length - 1]!.end] === '?'
      );
      if (end < 0) continue;
      const word = words[first + end]!;
      if (/^[\p{Lu}\p{Lt}]\p{M}*\p{Ll}/u.test(text.slice(word.start, word.end)))
        continue;
      // A list of possible outcomes can name status values.
      if (
        word.form === 'completed' &&
        /^,[ \t]*(?:failed|pending|cancell?ed|unknown)\b/iu.test(
          text.slice(word.end, word.end + 24)
        )
      )
        continue;
      // A supplied form can differ in length or spelling from the source.
      // Skip the subject only when the original token has a contraction.
      const head = words[first + i]!;
      const suffix = /'(?:s|m|d|ve|re|ll)$/u.exec(head.form);
      let start = head.start;
      if (suffix && !ruleModal.has(head.form.slice(0, suffix.index))) {
        const apostrophe = text
          .slice(head.start, head.end)
          .search(/['‘’ʼ＇](?:[\u00ad\u2060]*[a-z]){1,2}[\u00ad\u2060]*$/iu);
        if (apostrophe >= 0) start += apostrophe;
      }
      report(i, end, start);
      i = end;
    }
  }
);
