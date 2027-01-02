import {
  br,
  bullets,
  code,
  few,
  h,
  library,
  marked,
  numbers,
  p,
  quote,
  rule,
  title,
} from '../documents.mjs';

export const covers = [
  'editor/WritingNotes.tsx',
  'editor/noteLayout.ts',
  'editor/checks.ts',
  'editor/Page.tsx',
  'grading/index.ts',
  'grading/analyze.ts',
  'grading/projection.ts',
  'grading/worker.ts',
];

const HARD =
  'The keeper of the old mill, who had lived beside the river since the winter when the bridge fell, told us that the water would rise before the morning.';
const VERY_HARD =
  'The keeper of the old mill, who had lived beside the river since the long winter when the stone bridge fell into the water, told all of the visitors who came by boat that the water would rise before the morning and carry the gates, the fences and the small boats down to the sea.';
/** The settings with every check on, also the one for adverbs, which is off by itself. */
const all = { checks: { target: { hard: 10, veryHard: 14 }, disabled: [] } };
/** A passage for every check. */
const every = [
  p(HARD),
  p(VERY_HARD),
  p('The keeper closed the gate quickly.'),
  p('The letter was written by the keeper.'),
  p('We utilize the boat in order to cross.'),
  p('Perhaps the river will rise.'),
  p('It was a very cold winter.'),
  p('As a matter of fact, the boats stayed in.'),
  p('The boats moved slowly.'),
  p('She made a decision about the boats.'),
  p('It is not uncommon for the river to rise.'),
];
const crowded = () =>
  library({
    title: 'Crowded',
    content: [
      p('The river is calm.'),
      p(
        'It was very cold, and perhaps the letter was written quickly by the keeper.'
      ),
      p('Really cold. The boats moved slowly.'),
      p('The end.'),
    ],
  });
const notes = { in: ['region', 'Suggestions'] };
const passive = [
  'button',
  'Passive voice “was written” Consider naming who performed the action.',
  notes,
];

export const scenes = [
  {
    name: 'one of every kind',
    size: [1280, 1100],
    stored: {
      documents: library({ title: 'Every check', content: every }),
      settings: all,
    },
  },
  {
    name: 'in the dark',
    size: [1280, 1100],
    theme: 'dark',
    stored: {
      documents: library({ title: 'Every check', content: every }),
      settings: all,
    },
  },
  {
    name: 'several in one line',
    stored: { documents: crowded(), settings: all },
    async play({ click, clickText, capture }) {
      await capture('at rest');
      await clickText('quickly');
      await capture('a click on a passage selects its note');
      await clickText('The end.');
      await capture('a click beside it ends that');
      await click(...passive);
      await capture('a click on a note selects its passage');
    },
  },
  {
    name: 'a passage fades after a while',
    stored: { documents: crowded(), settings: all },
    async play({ click, wait, capture }) {
      await click(...passive.slice(0, 2), { ...notes, time: 0 });
      await wait(2400);
      await capture('just before');
      await wait(300);
      await capture('halfway');
      await wait(500);
      await capture('after it');
    },
  },
  {
    name: 'typing goes on after a note was chosen',
    stored: { documents: crowded(), settings: all },
    async play({ click, type, capture }) {
      await click(...passive);
      await type('x');
      await capture('replaces the passage');
    },
  },
  {
    name: 'a note is dismissed',
    stored: { documents: crowded(), settings: all },
    async play({ click, clickText, type, press, reload, capture }) {
      await click('button', 'Dismiss comment', { nth: 0 });
      await capture('gone');
      await clickText('The end.', { side: 'end' });
      await type(' Of it.');
      await capture('stays away while other text changes');
      await press('Mod+z');
      await capture('undo does not bring it back');
      await clickText('very', { side: 'end' });
      await type(' very');
      await capture('a new one comes');
      await reload();
      await capture('all are back after the page loads again');
    },
  },
  {
    name: 'notes follow what is written',
    stored: { documents: crowded(), settings: all },
    async play({ clickText, type, press, capture }) {
      await clickText('The river is calm.', { side: 'end' });
      await type(' It is really calm.', { time: 0 });
      await capture('right after the last key');
      await type('');
      await capture('a second later');
      await press('Enter');
      await capture('the others move down');
      await press('Mod+a');
      await press('Backspace');
      await capture('none without a text');
    },
  },
  {
    name: 'the panel is hidden',
    stored: { documents: crowded(), settings: all },
    async play({ click, clickText, capture }) {
      await click('button', 'Toggle writing suggestions');
      await capture('only the passages are marked');
      await clickText('slowly');
      await capture('a click on one shows the panel');
    },
  },
  {
    name: 'everything is selected, with an empty line at the end',
    stored: { documents: crowded() },
    async play({ click, clickText, press, capture }) {
      await clickText('The end.', { side: 'end' });
      await press('Enter');
      await press('Mod+a');
      await capture('beside notes');
      await click('button', 'Toggle writing suggestions');
      await press('Mod+a');
      await capture('without notes, the last line has nothing');
    },
  },
  {
    name: 'with the keyboard',
    stored: { documents: crowded(), settings: all },
    async play({ find, press, walk, capture }) {
      await find('button', 'Dismiss comment', { nth: 0 }).focus();
      await walk(3);
      await capture('the next notes');
      await press('Enter');
      await capture('Enter on one');
    },
  },
  {
    name: 'a click on selected text',
    stored: { documents: crowded() },
    async play({ clickText, press, capture }) {
      await clickText('written', { times: 2 });
      await capture('a word is selected');
      await clickText('written');
      await capture('a click on it');
      await clickText('written');
      await capture('another click there');
      await press('Mod+a');
      await clickText('calm');
      await capture('a click beside all marks');
      await clickText('calm');
      await capture('another click beside them');
      await clickText('written', { button: 'right' });
      await press('Escape');
      await capture('after a menu');
    },
  },
  {
    name: 'the mouse is over a note',
    stored: { documents: crowded(), settings: all },
    async play({ hover, hoverText, capture }) {
      await hover(...passive);
      await capture('over a note');
      await hover('button', 'Dismiss comment', { nth: 1 });
      await capture('over its button');
      await hoverText('slowly');
      await capture('over a passage');
    },
  },
  {
    name: 'a note far down in a long document',
    size: [1280, 500],
    stored: {
      documents: library({
        title: 'Long',
        content: [
          p('It was very cold.'),
          ...Array.from({ length: 30 }, (_, i) => p(`Day ${i + 1}.`)),
          p('The letter was written by the keeper.'),
          ...Array.from({ length: 30 }, (_, i) => p(`Night ${i + 1}.`)),
        ],
      }),
    },
    async play({ click, capture }) {
      await click(...passive);
      await capture('the page goes there');
      await click(
        'button',
        'Intensifiers “very” Consider a stronger word that can stand on its own.',
        notes
      );
      await capture('and back up');
    },
  },
  {
    name: 'below the text in a narrow window',
    size: [860, 800],
    stored: { documents: crowded(), settings: all },
    async play({ click, clickText, capture }) {
      await capture('at rest');
      await clickText('slowly');
      await capture('the note of a passage');
      await click(...passive);
      await capture('the passage of a note');
      await click('button', 'Toggle writing suggestions');
      await capture('hidden');
    },
  },
  {
    name: 'on a phone',
    phone: true,
    stored: { documents: crowded(), settings: all },
    async play({ tap, capture }) {
      await capture('at rest');
      await tap('button', 'Toggle writing suggestions');
      await capture('shown');
    },
  },
  {
    name: 'many',
    stored: {
      settings: all,
      documents: library({
        title: 'Many',
        content: Array.from({ length: 40 }, (_, i) =>
          p(`Day ${i + 1} was very cold, and the letter was written quickly.`)
        ),
      }),
    },
    async play({ scroll, capture }) {
      await capture('at the top');
      await scroll({ x: 500, y: 400 }, 3000);
      await capture('further down');
    },
  },
  {
    // There are more notes than lines, so each stands below the one before it. Where they are at the end depends on how high
    // all the blocks are that nobody has seen on the way.
    name: 'the end of a long document with blocks of every kind',
    stored: {
      settings: all,
      documents: library({
        title: 'Long',
        content: [
          title('Long'),
          ...Array.from({ length: 15 }, (_, i) => [
            h((i % 6) + 1, `Day ${i + 1}`),
            p('It was very cold, and the letter was written quickly.'),
            bullets('The boats moved slowly.', [
              p('It was really cold.'),
              numbers('Perhaps they stayed in.', 'Perhaps not.'),
            ]),
            quote(p('It was very cold, and the gate was closed slowly.')),
            p('The river is calm.', br, 'The boats are old.', br, 'The end.'),
            code('js', 'const boats = 2;\nconst rivers = 1;'),
            rule,
          ]).flat(),
        ],
      }),
    },
    async play({ clickText, press, capture }) {
      await clickText('It was very cold');
      await press('Mod+ArrowDown');
      await capture('at its end');
    },
  },
  {
    name: 'a passage with several formats and blocks',
    stored: {
      documents: library({
        content: [
          h(2, 'The very old mill'),
          p('The letter ', marked('was', 'strong'), ' written by the keeper.'),
          code('', 'It was very cold.'),
          code('js', '// It was very cold.'),
          p('Write ', marked('very', 'code'), ' here.'),
        ],
      }),
    },
  },
  {
    // The margin of the paragraph in it is above the document then.
    name: 'a quotation comes first',
    stored: {
      documents: library({
        content: [
          quote(p('The letter was written by the keeper.')),
          p('The boats moved slowly.'),
        ],
      }),
    },
  },
  {
    name: 'no suggestions',
    stored: { documents: few() },
  },
];
