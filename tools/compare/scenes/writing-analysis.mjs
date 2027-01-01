import { few, library, p } from '../documents.mjs';

export const covers = [
  'editor/Writing.tsx',
  'editor/checks.ts',
  'library/settings.ts',
  'editor/Surfaces.tsx',
  'grading/analyze.ts',
];

const mixed = () =>
  library({
    title: 'Mixed',
    content: [
      p('The river is calm.'),
      p(
        'It was very cold, and perhaps the letter was written quickly by the keeper.'
      ),
      p('Really cold. The boats moved slowly.'),
      p(
        'The keeper of the old mill, who had lived beside the river since the winter when the bridge fell, told us that the water would rise before the morning.'
      ),
    ],
  });
const graded = [
  ['Nothing', ''],
  ['Very easy', 'See the dog run. It is fun.'],
  [
    'Easy',
    'The river is high. We took the small boat across the lake and came home before dinner, because the children were tired and hungry.',
  ],
  [
    'Moderate',
    'The administration postponed the announcement because several departments had not submitted their documentation before the deadline.',
  ],
  [
    'Difficult',
    'Institutional considerations notwithstanding, the interdepartmental reorganization necessitated unprecedented administrative accommodations throughout the organization.',
  ],
];
/** The button names the grade, which isn't the same in every scene. */
const show = ['button', /^Readability/];
const analysis = { in: ['region', 'Writing analysis'] };
const rules = async ({ click }) => {
  await click(...show);
  await click('button', 'Manage rules');
};

export const scenes = [
  ...graded.map(([name, text]) => ({
    name: `the grade of a text that is ${name.toLowerCase()}`,
    stored: { documents: library({ title: name, content: [p(text)] }) },
    async play({ click, capture }) {
      await click(...show);
      await capture();
    },
  })),
  {
    name: 'the grade changes while someone writes',
    stored: {
      documents: library({ title: 'Short', content: [p('See the dog run.')] }),
    },
    async play({ clickText, type, press, capture }) {
      await clickText('run.', { side: 'end' });
      await type(' Institutional considerations necessitated a postponement.');
      await capture('harder');
      await press('Mod+a');
      await press('Backspace');
      await capture('without a text');
    },
  },
  {
    name: 'groups unfold and lead to a passage',
    stored: { documents: mixed() },
    async play({ click, capture }) {
      await click(...show);
      await capture('open');
      await click('button', 'Intensifiers 2', analysis);
      await capture('one group');
      await click('button', 'Passive voice 1', analysis);
      await capture('another one closes the first');
      await click('button', '“was written”', analysis);
      await capture('shows the passage');
      await click(...show);
      await capture('opens again with all closed');
    },
  },
  {
    name: 'it closes in every way',
    stored: { documents: mixed() },
    async play({ click, clickText, press, capture }) {
      await click(...show);
      await press('Escape');
      await capture('with Escape');
      await click(...show);
      await click('button', 'Close writing analysis');
      await capture('with its button');
      await click(...show);
      await click(...show);
      await capture('with the button that opened it');
      await click(...show);
      await clickText('calm');
      await capture('with a click beside it');
    },
  },
  {
    name: 'a check is switched off',
    stored: { documents: mixed() },
    async play({ click, reload, capture }) {
      await rules({ click });
      await capture('the rules');
      await click('switch', 'Passive voice');
      await capture('off');
      await click('button', 'Back');
      await capture('back');
      await reload();
      await capture('still off after the page loads again');
      await rules({ click });
      await click('switch', 'Passive voice');
      await capture('on again');
    },
  },
  {
    name: 'the check for adverbs is switched on',
    stored: { documents: mixed() },
    async play({ click, reload, capture }) {
      await rules({ click });
      await click('switch', 'Adverbs');
      await capture('on');
      await click('button', 'Back');
      await click('button', 'Adverbs 2', analysis);
      await capture('finds two');
      await reload();
      await capture('still on after the page loads again');
    },
  },
  {
    name: 'the checks were chosen in an earlier version',
    stored: {
      documents: mixed(),
      settings: {
        settings: {
          target: { hard: 8, veryHard: 12 },
          disabled: ['english.passive'],
        },
      },
    },
    async play({ click, reload, capture }) {
      await rules({ click });
      await capture('adverbs are off too');
      await click('switch', 'Adverbs');
      await reload();
      await capture('on, and the others as before');
    },
  },
  {
    name: 'the checks cannot be saved',
    stored: { documents: mixed(), full: true },
    async play({ click, capture }) {
      await rules({ click });
      await click('switch', 'Passive voice');
      await capture('says so');
      await click('button', 'Back');
      await capture('off all the same');
    },
  },
  {
    name: 'every check is off',
    stored: {
      documents: mixed(),
      settings: {
        checks: {
          target: { hard: 10, veryHard: 14 },
          disabled: [
            'difficulty.hard',
            'difficulty.veryHard',
            'english.adverb',
            'english.passive',
            'english.complex',
            'english.qualifier',
            'english.intensifier',
            'english.filler',
            'english.weakVerbUse',
            'english.hiddenAction',
            'english.negativeOrIndirect',
          ],
        },
      },
    },
    async play({ click, capture }) {
      await click(...show);
      await capture('no suggestions');
      await click('button', 'Manage rules');
      await capture('the rules');
    },
  },
  {
    name: 'who the text is for',
    stored: { documents: mixed() },
    async play({ click, capture }) {
      await rules({ click });
      await click('button', 'Accessible');
      await capture('everyone');
      await click('button', 'Technical');
      await capture('experts');
      await click('button', 'Normal');
      await capture('normal again');
    },
  },
  {
    name: 'the limits move with the keyboard',
    stored: { documents: mixed() },
    async play({ click, find, press, capture }) {
      const lower = find('slider', 'Hard to read');
      await rules({ click });
      await lower.focus();
      await press('ArrowLeft');
      await capture('the focus jumps away after the first step');
      await lower.focus();
      await press('ArrowLeft', { times: 2 });
      await capture('two grades less');
      await press('End');
      await capture('as far as the other one allows');
      await press('Home');
      await capture('as low as possible');
      await find('slider', 'Very hard to read').focus();
      await press('ArrowRight', { times: 2 });
      await capture('the upper one');
    },
  },
  {
    name: 'the limits move with the mouse',
    stored: { documents: mixed() },
    async play({ click, find, drag, capture }) {
      await rules({ click });
      const box = await find('slider', 'Hard to read').boundingBox();
      const at = (grade) => ({
        x: box.x + 8 + ((box.width - 16) * (grade - 1)) / 17,
        y: box.y + box.height / 2,
      });
      await drag(at(10), at(6), { drop: false });
      await capture('on its way');
      await drag(at(6), at(7));
      await capture('a little back');
    },
  },
  {
    name: 'Tab goes through it',
    stored: { documents: mixed() },
    async play({ click, walk, capture }) {
      await click(...show);
      await walk(9);
      await capture('the suggestions');
      await click('button', 'Manage rules');
      await walk(18);
      await capture('the rules');
    },
  },
  {
    name: 'in a low window',
    size: [1000, 360],
    stored: { documents: mixed() },
    async play({ click, scroll, capture }) {
      await click(...show);
      await capture('the suggestions');
      await click('button', 'Manage rules');
      await capture('the rules');
      await scroll(['switch', 'Adverbs', analysis], 400);
      await capture('the last of them');
    },
  },
  {
    name: 'in a small window',
    size: [620, 620],
    stored: { documents: mixed() },
    async play({ click, capture }) {
      await click(...show);
      await capture('the suggestions');
      await click('button', 'Manage rules');
      await capture('the rules');
    },
  },
  {
    name: 'on a phone',
    phone: true,
    stored: { documents: mixed() },
    async play({ tap, capture }) {
      await tap(...show);
      await capture('the suggestions');
      await tap('button', 'Manage rules');
      await capture('the rules');
    },
  },
  {
    name: 'in the dark',
    theme: 'dark',
    stored: { documents: mixed() },
    async play({ click, capture }) {
      await click(...show);
      await capture('the suggestions');
      await click('button', 'Manage rules');
      await capture('the rules');
    },
  },
  {
    name: 'without colors of its own',
    media: { forcedColors: 'active' },
    stored: { documents: mixed() },
    async play({ click, capture }) {
      await capture('the page');
      await click(...show);
      await capture('the suggestions');
      await click('button', 'Manage rules');
      await capture('the rules');
    },
  },
  {
    name: 'the mouse is over its parts',
    stored: { documents: mixed() },
    async play({ click, hover, capture }) {
      await hover(...show);
      await capture('over the button');
      await click(...show);
      await hover('button', 'Intensifiers 2', analysis);
      await capture('over a group');
      await click('button', 'Intensifiers 2', analysis);
      await hover('button', '“very”', analysis);
      await capture('over a passage');
      await click('button', 'Manage rules');
      await hover('switch', 'Adverbs');
      await capture('over a switch');
    },
  },
  {
    name: 'nothing is written yet',
    stored: { documents: library({}) },
    async play({ click, capture }) {
      await click(...show);
      await capture();
    },
  },
  {
    name: 'an ordinary text',
    stored: { documents: few() },
    async play({ click, capture }) {
      await click(...show);
      await capture('no suggestions');
    },
  },
];
