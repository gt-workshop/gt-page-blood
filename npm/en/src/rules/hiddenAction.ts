import {
  rulePairs,
  ruleTerms,
  ruleDeterminers,
  ruleAdverb,
  ruleAdjuncts,
  ruleTimes,
  rulePronouns,
} from './words.js';
import { defineRule } from './run.js';

const ruleActions = new Map<string, Set<string>>();
rulePairs(
  ruleActions,
  'make makes made making',
  `
  adjustment adjustments announcement announcements apology appearance attempt attempts
  assessment change changes choice choices comparison comparisons contribution contributions
  decision decisions determination discovery discoveries improvement improvements
  inquiry inquiries investigation judgment observation observations payment payments
  plan plans prediction predictions proposal proposals recommendation recommendations reduction
  reference request requests selection statement statements suggestion suggestions
`
);
rulePairs(
  ruleActions,
  'conduct conducts conducted conducting carry-out',
  `
  analysis analyses assessment assessments audit audits evaluation evaluations
  examination examinations experiment experiments inspection inspections
  investigation investigations review reviews search searches study studies survey surveys
`
);
rulePairs(
  ruleActions,
  'do does did done doing perform performs performed performing',
  `
  analysis analyses assessment assessments audit audits calculation calculations
  evaluation evaluations examination examinations inspection inspections
  investigation investigations review reviews search searches study studies test tests
`
);
rulePairs(
  ruleActions,
  'give gives gave given giving',
  'approval consideration description explanation indication permission response'
);
rulePairs(
  ruleActions,
  'provide provides provided providing',
  'assistance confirmation description explanation guidance notification support'
);
rulePairs(
  ruleActions,
  'take takes taken took taking',
  'action actions look measurement measurements note steps'
);
rulePairs(
  ruleActions,
  'reach reaches reached reaching',
  'agreement conclusion conclusions decision decisions'
);
rulePairs(
  ruleActions,
  'offer offers offered offering',
  'assistance explanation suggestion suggestions'
);
rulePairs(ruleActions, 'issue issues issued issuing', 'warning warnings');
rulePairs(
  ruleActions,
  'have has had having',
  'conversation conversations debate discussion discussions impact influence look meeting meetings'
);
const ruleActionModifiers = ruleTerms(
  'better brief careful close closer complete detailed difficult final formal full further immediate important informed initial necessary new quick thorough'
);

function ruleActionEnd(forms: string[], i: number): number {
  let j = i + 1;
  let verb = forms[i]!;
  if (/^(?:carry|carries|carried|carrying)$/.test(verb) && forms[j] === 'out') {
    verb = 'carry-out';
    j++;
  }
  const nouns = ruleActions.get(verb);
  if (!nouns) return -1;
  if (ruleDeterminers.has(forms[j] ?? '')) j++;
  if (ruleActionModifiers.has(forms[j] ?? '')) j++;
  if (!nouns.has(forms[j] ?? '')) return -1;
  // A further content word may be the object of the verb. In “make a
  // payment schedule”, payment modifies schedule rather than naming an act.
  const after = forms[j + 1];
  return !after ||
    ruleAdjuncts.has(after) ||
    ruleTimes.has(after) ||
    ruleDeterminers.has(after) ||
    rulePronouns.has(after) ||
    ruleAdverb(after) ||
    /(?:ed|ing)$/u.test(after)
    ? j
    : -1;
}

export const hiddenAction = defineRule('hiddenAction', ({ forms }, report) => {
  for (let i = 0; i < forms.length - 1; i++) {
    const end = ruleActionEnd(forms, i);
    if (end >= 0) report(i, end);
  }
});
