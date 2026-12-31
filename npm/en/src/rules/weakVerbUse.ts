import { describesKeptObject, rulePairs } from './words.js';
import { defineRule } from './run.js';

const ruleWeakPairs = new Map<string, Set<string>>();
rulePairs(
  ruleWeakPairs,
  'run runs running ran',
  'quickly rapidly swiftly fast slowly hurriedly'
);
rulePairs(
  ruleWeakPairs,
  'walk walks walked walking',
  'quickly slowly quietly softly briskly heavily aimlessly cautiously'
);
rulePairs(
  ruleWeakPairs,
  'move moves moved moving go goes went gone going',
  'quickly slowly rapidly suddenly quietly silently carefully swiftly'
);
rulePairs(
  ruleWeakPairs,
  'say says saying said speak speaks spoke spoken speaking talk talks talked talking',
  'quietly softly loudly angrily sharply quickly slowly gently harshly nervously'
);
rulePairs(
  ruleWeakPairs,
  'look looks looked looking',
  'closely carefully briefly quickly intently angrily'
);
rulePairs(
  ruleWeakPairs,
  'eat eats ate eaten eating drink drinks drank drunk drinking',
  'quickly rapidly hungrily greedily slowly'
);
rulePairs(
  ruleWeakPairs,
  'hold holds held holding grab grabs grabbed grabbing',
  'firmly tightly'
);
rulePairs(
  ruleWeakPairs,
  'laugh laughs laughed laughing cry cries cried crying',
  'loudly softly quietly uncontrollably'
);
rulePairs(
  ruleWeakPairs,
  'hit hits hitting push pushes pushed pushing pull pulls pulled pulling',
  'hard forcefully gently violently'
);

export const weakVerbUse = defineRule('weakVerbUse', ({ forms }, report) => {
  for (let i = 0; i < forms.length - 1; i++) {
    const form = forms[i]!;
    const next = forms[i + 1]!;
    if (
      (ruleWeakPairs.get(form)?.has(next) &&
        !describesKeptObject(forms, i, next)) ||
      (form !== 'fast' && form !== 'hard' && ruleWeakPairs.get(next)?.has(form))
    )
      report(i, i + 1);
  }
});
