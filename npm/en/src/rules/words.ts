export function ruleTerms(list: string): Set<string> {
  return new Set(list.trim().split(/\s+/));
}

export function rulePairs(
  table: Map<string, Set<string>>,
  verbs: string,
  objects: string
): void {
  const choices = ruleTerms(objects);
  for (const verb of ruleTerms(verbs)) table.set(verb, choices);
}

// These need a verb in context. Exclude them from the suffix rule even
// when they also describe a schedule, as in “a weekly meeting”.
export const rulePositionAdverbs = ruleTerms(
  'hourly daily weekly monthly quarterly yearly early fast hard kindly'
);

// The suffix rule only sees words of five or more letters. Group exceptions
// by use so that related forms can be reviewed together.
const ruleNotAdverbs = ruleTerms(`
  assembly belly family folly jelly melancholy
  butterfly dragonfly firefly housefly mayfly
  anomaly homily monopoly panoply otherworldly webassembly
  apply reapply comply imply multiply reply supply resupply bully rally tally

  brotherly sisterly fatherly motherly neighborly neighbourly friendly unfriendly elderly
  cowardly godly kingly manly scholarly
  burly chilly curly fiddly gangly hilly portly prickly sickly smelly sparkly woolly
  comely ghastly ghostly jolly lively lonely lovely silly sprightly surly unruly
  costly deadly earthly goodly heavenly homely leisurely lowly stately worldly
  likely unlikely orderly disorderly readonly timely untimely unholy unsightly
  easterly northerly southerly westerly

  beverly bradly emily italy kimberly
  billy dolly holly kelly milly molly nelly polly sally shelly willy
`);
for (const word of rulePositionAdverbs) ruleNotAdverbs.add(word);

const ruleOtherAdverbs = ruleTerms(
  'always almost already never often seldom sometimes soon still usually'
);
export function ruleAdverb(form: string): boolean {
  if (!form.endsWith('ly')) return ruleOtherAdverbs.has(form);
  // Apply the same suffix rules to the head of a compound. "Read-only"
  // and "user-friendly" still fail the length or adjective test.
  const head = form.slice(form.lastIndexOf('-') + 1);
  return (
    head.length >= 5 &&
    /^[\p{L}\p{M}-]+$/u.test(form) &&
    !ruleNotAdverbs.has(head)
  );
}

export const ruleDeterminers = ruleTerms(
  'a an the this that these those my our your his her its their some any no'
);
export const ruleAdjuncts = ruleTerms(
  'about above across after against along among amongst around as at before behind below between beyond by during for from in into near of off on onto out over past since through throughout to toward towards under until upon with within without and but or nor so yet if when while whilst because that which who where how whether'
);
export const ruleTimes = ruleTerms(
  'now today tonight yesterday tomorrow later then last next every each again here there monday tuesday wednesday thursday friday saturday sunday'
);
export const ruleBe = ruleTerms(
  "am are is was were be been being isn't aren't wasn't weren't i'm he's she's it's that's who's what's we're you're they're"
);
export const ruleModal = ruleTerms(`
  can could will would shall should may might must cannot can't couldn't won't wouldn't shouldn't
  mustn't shan't needn't mightn't i'll you'll he'll she'll it'll they'll we'll i'd you'd he'd she'd we'd they'd
`);
export const ruleGet = ruleTerms('get gets got gotten getting');
export const rulePronouns = ruleTerms('i we you he she it they');

// “Keep the tests fast” has an object followed by an adjective. With
// a continuing action, as in “keep running fast”, the adverb still applies.
export function describesKeptObject(
  forms: string[],
  object: number,
  modifier: string
): boolean {
  if (modifier !== 'fast' && modifier !== 'hard') return false;
  if (object < 1 || forms[object]!.endsWith('ing')) return false;
  for (let i = object - 1; i >= Math.max(0, object - 3); i--) {
    const word = forms[i]!;
    if (/^(?:keep|keeps|kept|keeping)$/u.test(word)) return true;
    if (
      word.endsWith('ing') ||
      ruleAdjuncts.has(word) ||
      rulePronouns.has(word) ||
      ruleBe.has(word)
    )
      break;
  }
  return false;
}
