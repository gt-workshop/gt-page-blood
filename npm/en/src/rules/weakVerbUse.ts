import { ruleBe, rulePairs } from './words.js';
import { defineRule } from './run.js';

// Include only pairs that one stronger verb can replace, as "sprinted" can
// replace "ran quickly".
const ruleWeakPairs = new Map<string, Set<string>>();
rulePairs(ruleWeakPairs, 'burn burns burned burnt burning', 'brightly');
rulePairs(ruleWeakPairs, 'close closes closed closing', 'loudly');
rulePairs(
  ruleWeakPairs,
  'drink drinks drank drunk drinking',
  'quickly noisily'
);
rulePairs(ruleWeakPairs, 'eat eats ate eaten eating', 'quickly');
rulePairs(ruleWeakPairs, 'hold holds held holding', 'tightly');
rulePairs(ruleWeakPairs, 'laugh laughs laughed laughing', 'loudly quietly');
rulePairs(
  ruleWeakPairs,
  'look looks looked looking',
  'angrily briefly carefully closely quickly steadily'
);
rulePairs(ruleWeakPairs, 'move moves moved moving', 'quickly slowly');
rulePairs(ruleWeakPairs, 'rain rains rained raining', 'heavily lightly');
rulePairs(ruleWeakPairs, 'run runs ran running', 'quickly');
rulePairs(
  ruleWeakPairs,
  'say says said saying',
  'angrily loudly quietly softly'
);
rulePairs(ruleWeakPairs, 'shine shines shone shined shining', 'faintly');
rulePairs(ruleWeakPairs, 'sleep sleeps slept sleeping', 'lightly');
rulePairs(ruleWeakPairs, 'smile smiles smiled smiling', 'broadly smugly');
rulePairs(
  ruleWeakPairs,
  'speak speaks spoke spoken speaking',
  'loudly monotonously quietly softly'
);
rulePairs(ruleWeakPairs, 'talk talks talked talking', 'loudly quietly');
rulePairs(ruleWeakPairs, 'think thinks thought thinking', 'carefully deeply');
rulePairs(
  ruleWeakPairs,
  'walk walks walked walking',
  'aimlessly carefully leisurely quickly quietly slowly unsteadily'
);

// Some replacements need an object: "looked closely at" means "examined",
// but "look closely" alone has no shorter form.
function fitsContext(verb: string, adverb: string, next = ''): boolean {
  if (verb.startsWith('look'))
    return adverb === 'angrily' || adverb === 'quickly' || next === 'at';
  if (/^h[eo]ld/u.test(verb)) return /^(?:to|on|onto)$/u.test(next);
  if (/^th(?:ink|ought)/u.test(verb)) return next === 'about';
  // "Burns brightly colored paper" describes the paper.
  return !/^colou?red$/u.test(next);
}

export const weakVerbUse = defineRule('weakVerbUse', ({ forms }, report) => {
  for (let i = 0; i < forms.length - 1; i++) {
    const verb = forms[i]!;
    const adverb = forms[i + 1]!;
    if (
      ruleWeakPairs.get(verb)?.has(adverb) &&
      fitsContext(verb, adverb, forms[i + 2]) &&
      // In a passive, "the door was closed loudly", the agent is missing.
      (verb.endsWith('ing') || !ruleBe.has(forms[i - 1] ?? ''))
    )
      report(i, i + 1);
  }
});
