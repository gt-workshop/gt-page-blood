import { code, library, marked, p } from '../documents.mjs';

export const covers = [
  'src/remix/useRules.ts',
  'src/remix/rules.ts',
  'src/remix/ruleTools.ts',
  'src/remix/ruleRuntime.ts',
  'src/remix/ruleEngine.ts',
  'src/remix/rule.worker.ts',
  'src/editor/Writing.tsx',
];

const text = () =>
  library({
    title: 'Rivers',
    content: [
      p('The river runs past the old mill. It was very cold.'),
      p('A river is a river, also in ', marked('river', 'code'), '.'),
      code('', 'river'),
    ],
  });
const rule = (id, name, source, more = {}) => ({
  id,
  name,
  description: 'Say which one it is.',
  color: '#0a7d4f',
  source,
  ...more,
});
const find = (pattern) =>
  `function detect(text: string) {
  return [...text.matchAll(${pattern})].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
  }));
}`;
const rivers = rule('rivers', 'Rivers', find('/river/gi'));
const show = ['button', /^Readability/];
const analysis = { in: ['region', 'Writing analysis'] };

export const scenes = [
  {
    name: 'a rule marks what it finds',
    stored: { documents: text(), rules: [rivers] },
    async play({ clickText, click, capture }) {
      await capture('at rest');
      await clickText('river', { nth: 1 });
      await capture('its note');
      await click(...show);
      await click('button', 'Rivers 4', analysis);
      await capture('its group');
      await click('button', 'Manage rules');
      await capture('among the rules');
    },
  },
  {
    name: 'a rule is switched off',
    stored: { documents: text(), rules: [rivers] },
    async play({ click, reload, capture }) {
      await click(...show);
      await click('button', 'Manage rules');
      await click('switch', 'Rivers');
      await capture('off');
      await reload();
      await capture('still off after the page loads again');
    },
  },
  {
    name: 'a rule follows what is written',
    stored: { documents: text(), rules: [rivers] },
    async play({ clickText, type, capture }) {
      await clickText('cold.', { side: 'end' });
      await type(' Then the river rose.');
      await capture();
    },
  },
  {
    name: 'several rules over the same words',
    stored: {
      documents: text(),
      rules: [
        rivers,
        rule('mills', 'Mills and much more', find('/the old mill/g'), {
          color: '#c0392b',
          description:
            'A long description that goes on for more than one line of the note, to see where it ends.',
        }),
        rule('old', 'Old', find('/old/g'), { color: '#8e44ad' }),
      ],
    },
    async play({ click, capture }) {
      await capture('at rest');
      await click(...show);
      await click('button', 'Manage rules');
      await capture('the rules');
    },
  },
  {
    name: 'one rule fails',
    stored: {
      documents: text(),
      rules: [rivers, rule('broken', 'Broken', 'function detect(text) {')],
    },
    async play({ click, capture }) {
      await click(...show);
      await capture('says so');
      await click('button', 'Manage rules');
      await capture('says which one');
      await click('switch', 'Broken');
      await click('button', 'Back');
      await capture('the message goes away with it');
    },
  },
  {
    name: 'rules fail in every way',
    size: [1280, 1000],
    stored: {
      documents: text(),
      rules: [
        rule('none', 'No function', 'const a = 1;'),
        rule('throws', 'Throws', 'function detect() { throw 1 }'),
        rule('range', 'Out of range', 'function detect() { return [{}] }'),
        rule('endless', 'Endless', 'function detect() { for (;;); }'),
        rule('list', 'No list', 'function detect() { return 1 }'),
        rivers,
      ],
    },
    async play({ click, capture }) {
      await click(...show);
      await capture('says how many');
      await click('button', 'Manage rules');
      await capture('says which ones');
    },
  },
  {
    name: 'a rule finds too much',
    stored: {
      documents: library({
        title: 'Many',
        content: [p('a '.repeat(600))],
      }),
      rules: [rule('letters', 'Letters', find('/a/g'))],
    },
    async play({ click, capture }) {
      await click(...show);
      await capture();
    },
  },
  {
    name: 'rules that are not valid',
    stored: { documents: text(), rules: [{ ...rivers, color: 'green' }] },
  },
  {
    name: 'more rules than there may be',
    stored: {
      documents: text(),
      rules: Array.from({ length: 21 }, (_, i) =>
        rule(`rule-${i}`, `Rule ${i}`, find('/river/g'))
      ),
    },
  },
  {
    name: 'none run in safe mode',
    address: '/?safe=1',
    stored: { documents: text(), rules: [rivers] },
    async play({ click, capture }) {
      await click(...show);
      await click('button', 'Manage rules');
      await capture();
    },
  },
];
