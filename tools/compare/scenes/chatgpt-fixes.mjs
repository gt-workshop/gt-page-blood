// The fixes that ChatGPT writes for suggestions: how they are drafted, checked, shown and applied, and what happens when
// it fails or somebody writes meanwhile.
import {
  customRule,
  h,
  library,
  link,
  marked,
  matching,
  notes,
  p,
  quote,
} from '../documents.mjs';
import { AT, refusal, says } from '../app/openai.mjs';

export const covers = [
  'editor/fixes.ts',
  'editor/fixLimits.ts',
  'editor/fixReview.ts',
  'editor/WritingNotes.tsx',
  'editor/Page.tsx',
  'library/chatgpt.ts',
  'remix/chatgpt-edit.server.ts',
  'workspace/useChatGPT.ts',
  'apps/desktop/src/chatgpt.ts',
  'apps/desktop/src/fixCache.ts',
  'apps/desktop/src/requestLimit.ts',
];

const HOPE = 'We really hope so.';
const LETTER = 'The letter was written by Sam.';
const MEETING =
  'When the village council met on Friday to discuss the construction of a new bridge over the river that divides the village into two separate neighborhoods, the members decided to ask the county for additional funding before construction could begin.';
const SHORT =
  'On Friday, the village council discussed a new bridge. It would span the river between two neighborhoods. The council will ask the county for more money before work starts.';
/** Drafts that bring a suggestion of their own. */
const HASTY = SHORT.replace('discussed', 'really discussed');
const PASSIVE = SHORT.replace(
  'the village council discussed a new bridge',
  'a new bridge was discussed by the village council'
);
const HURT = 'I was really hurt by the resolution.';

const FIXES = {
  really: '',
  'was written': { original: LETTER, replacement: 'Sam wrote the letter.' },
  'was really hurt': {
    original: HURT,
    replacement: 'The resolution really hurt me.',
  },
  'was hurt': {
    original: HURT.replace('really ', ''),
    replacement: 'The resolution hurt me.',
  },
};

/** `texts` are the paragraphs of the document. Somebody has signed in, unless `kept` is undefined. */
const scene = (name, texts, play, { fixes, stored, ...more } = {}) => ({
  name,
  app: {},
  chatgpt: {
    fixes: { ...FIXES, ...fixes },
    kept: 'kept' in more ? more.kept : {},
  },
  stored: { documents: library(notes(...texts)), ...stored },
  // Nothing has been asked yet.
  opening: 300,
  play,
  ...more,
});
/** Waits until everything is asked, answered and checked. */
const shown = (more) => async (person) => {
  await person.wait(3000);
  await more?.(person);
  await person.capture();
};
const apply = ({ click }, options) => click('button', 'Apply', options);

/** What OpenAI may answer instead of a fix. */
const NO_FIX = {
  'the plan is used up': refusal(429),
  'OpenAI is busy': refusal(503),
  'the account isn’t allowed to': refusal(403),
  'OpenAI doesn’t understand': refusal(400),
  'OpenAI is out of order': refusal(500),
  'OpenAI can’t be reached': { down: true },
  'ChatGPT refuses': says('', { type: 'response.refusal.done' }),
  'ChatGPT stops in the middle': says('', { type: 'response.incomplete' }),
  'the answer breaks off': says('{ "fixes":', null),
  'the plan is used up in the middle': says('{ "fixes":', {
    type: 'response.failed',
    response: {
      error: { code: 'subscription_sharing_usage_limit_exceeded' },
    },
  }),
  'the answer isn’t JSON': says('Sure, here it is!'),
  'the answer is about something else': says(
    '{ "fixes": [{ "id": 7, "original": null, "replacement": "certainly" }] }'
  ),
  'the answer has more than one line': says(
    '{ "fixes": [{ "id": 0, "original": null, "replacement": "a\\nb" }] }'
  ),
  'the answer misses the fix': says('{ "fixes": [] }'),
};

/** More suggestions than GT Page asks about by itself. */
const MANY = Array.from(
  { length: 41 },
  (_, i) => `Group ${i + 1} really left.`
);

export const scenes = [
  scene('a word less', [HOPE], async (person) => {
    const { capture, hold, press, release, wait } = person;
    await hold(AT.fixes);
    await capture('the suggestion');
    await wait(2000);
    await capture('drafting');
    await release(AT.fixes, { again: true });
    await capture('checking');
    await release(AT.fixes);
    await capture('the fix');
    await apply(person);
    await capture('applied');
    await press('Mod+z');
    await capture('undone');
  }),
  scene('another sentence', [LETTER], async (person) => {
    const { capture, press, wait } = person;
    await wait(3000);
    await capture('the fix');
    await apply(person);
    await capture('applied');
    await press('Mod+z');
    await press('Mod+Shift+z');
    await capture('undone and done again');
  }),
  scene(
    'several sentences instead of one',
    [MEETING],
    async (person) => {
      const { capture, wait } = person;
      await wait(3000);
      await capture('the fix');
      await apply(person);
      await capture('applied');
    },
    { fixes: { [MEETING]: SHORT } }
  ),
  scene('applying with the keyboard', [HOPE], async (person) => {
    const { capture, find, press, wait } = person;
    await wait(3000);
    await find('button', 'Dismiss comment').focus();
    await press('Tab');
    await capture('at the fix');
    await press('Enter');
    await capture('applied');
  }),
  scene('the pointer over a fix', [HOPE], async (person) => {
    const { capture, hover, wait } = person;
    await wait(3000);
    await hover('button', 'Apply');
    await capture();
  }),
  scene('a click on the marked word', [HOPE], async (person) => {
    const { capture, clickText, wait } = person;
    await wait(3000);
    await clickText('really', { within: '.ProseMirror' });
    await capture();
  }),
  scene(
    'drafts with mistakes',
    [MEETING],
    async (person) => {
      const { capture, hold, release, wait } = person;
      await hold(AT.fixes);
      await wait(2000);
      await release(AT.fixes, { again: true });
      await capture('the first has an intensifier');
      await release(AT.fixes, { again: true });
      await capture('the second is passive');
      await release(AT.fixes, { again: true });
      await capture('the third is good');
      await release(AT.fixes);
      await capture('the fix');
    },
    { fixes: { [MEETING]: [HASTY, PASSIVE, SHORT] } }
  ),
  scene('no draft is good', [MEETING], shown(), {
    fixes: { [MEETING]: [HASTY, PASSIVE] },
  }),
  scene('ChatGPT comes back to an earlier draft', [MEETING], shown(), {
    fixes: { [MEETING]: [HASTY, PASSIVE, HASTY] },
  }),
  scene('a draft that says something twice', [LETTER], shown(), {
    fixes: {
      'was written': ['Sam wrote the letter', FIXES['was written']],
    },
  }),
  scene('a draft that quotes another text', [LETTER], shown(), {
    fixes: {
      'was written': { original: 'The letter was sent.', replacement: 'No.' },
    },
  }),
  scene('ChatGPT changes its mind', [HOPE], shown(), {
    fixes: { really: { replacement: '', isUnsure: true } },
  }),
  scene('ChatGPT knows nothing better', [HOPE], shown(), {
    fixes: { really: null },
  }),
  scene('two fixes', [HOPE, LETTER], async (person) => {
    const { capture, wait } = person;
    await wait(3000);
    await capture('both');
    await apply(person, { in: ['article'], nth: 1 });
    await capture('the second is applied');
    await apply(person);
    await capture('both are applied');
  }),
  ...[
    ['the word first', 0],
    ['the sentence first', 1],
  ].map(([name, nth]) =>
    scene(`a word within a sentence, ${name}`, [HURT], async (person) => {
      const { capture, wait } = person;
      await wait(3000);
      await capture('both');
      await apply(person, { nth });
      await capture('the first is applied');
      await wait(5000);
      await capture('a new one for the other');
      await apply(person);
      await capture('both are applied');
    })
  ),
  scene('the same text twice', [HOPE, HOPE], async (person) => {
    const { capture, wait } = person;
    await wait(3000);
    await capture('asked once');
    await apply(person, { nth: 1 });
    await capture('the second is applied');
  }),
  scene(
    'more than eight at once',
    Array.from({ length: 10 }, (_, i) => `We really left room ${i + 1}.`),
    async (person) => {
      const { capture, hold, release, wait } = person;
      await hold(AT.fixes);
      await wait(2000);
      await capture('the first eight');
      await release(AT.fixes, { again: true });
      await capture('the next step');
      await release(AT.fixes);
      await wait(2000);
      await capture('all');
    },
    { size: [1280, 1400] }
  ),
  scene('dismissing meanwhile', [HOPE, LETTER], async (person) => {
    const { capture, click, hold, release, wait } = person;
    await hold(AT.fixes);
    await wait(2000);
    await click('button', 'Dismiss comment', { nth: 0 });
    await capture('one is dismissed');
    await click('button', 'Dismiss comment');
    await capture('both are dismissed');
    await release(AT.fixes);
    await capture('the answer comes too late');
  }),
  scene('writing in the sentence meanwhile', [HOPE], async (person) => {
    const { capture, clickText, hold, release, type, wait } = person;
    await hold(AT.fixes);
    await wait(2000);
    await clickText('so.', { side: 'end' });
    await type(' Yes', { time: 0 });
    await capture('at once');
    await wait(1000);
    await capture('a moment later');
    await release(AT.fixes);
    await capture('the old answer comes');
    await wait(8000);
    await capture('a new fix');
  }),
  scene('writing elsewhere meanwhile', [HOPE, 'Well'], async (person) => {
    const { capture, clickText, hold, release, type, wait } = person;
    await hold(AT.fixes);
    await wait(2000);
    await clickText('Well', { side: 'end' });
    await type(', yes');
    await capture('still drafting');
    await release(AT.fixes);
    await wait(2000);
    await capture('the fix');
  }),
  scene('writing after the fix', [HOPE], async (person) => {
    const { capture, clickText, type, wait } = person;
    await wait(3000);
    await clickText('We', { side: 'start' });
    await type('But ');
    await capture('another sentence now');
    await wait(8000);
    await capture('a new fix');
  }),
  scene('writing before the fix in another line', [HOPE], async (person) => {
    const { capture, press, type, wait } = person;
    await wait(3000);
    await person.clickText('We', { side: 'start' });
    await type('Yes.');
    await press('Enter');
    await capture();
  }),
  scene(
    'writing far away in the same sentence',
    [
      `We really left, and ${'the day was long and the road was dry and '.repeat(5)}we saw the sea.`,
    ],
    async (person) => {
      const { capture, clickText, type, wait } = person;
      await wait(3000);
      await capture('the fix');
      await clickText('the sea', { side: 'end' });
      await type('s');
      await capture('changed');
      await wait(8000);
      await capture('a new fix');
    }
  ),
  scene('writing word after word', ['So'], async (person) => {
    const { capture, clickText, type, wait } = person;
    await wait(2000);
    await clickText('So', { within: '.ProseMirror', side: 'end' });
    await type(' we really hope');
    await wait(3000);
    await capture('the first');
    await type(' that');
    await wait(3000);
    await capture('the next waits');
    await wait(4000);
    await capture('the second');
    await type(' all');
    await wait(5000);
    await capture('another one waits');
    await wait(6000);
    await capture('the third');
  }),
  scene(
    'another document meanwhile',
    [],
    async (person) => {
      const { capture, click, hold, release, wait } = person;
      const sidebar = { in: ['complementary'] };
      await hold(AT.fixes);
      await wait(2000);
      await click('button', /^Plans/, sidebar);
      await capture('the other document');
      await release(AT.fixes);
      await wait(2000);
      await click('button', /^Notes/, sidebar);
      await wait(3000);
      await capture('back again');
      await click('button', /^Plans/, sidebar);
      await click('button', /^Notes/, sidebar);
      await capture('the fix is still known');
    },
    {
      stored: {
        documents: library(notes(HOPE), {
          title: 'Plans',
          content: [p('No.')],
        }),
      },
    }
  ),
  ...Object.entries(NO_FIX).map(([name, answer]) =>
    scene(name, [HOPE], async (person) => {
      const { capture, click, wait } = person;
      person.answer(AT.fixes, answer);
      await wait(3000);
      await capture('no fix');
      person.answer(AT.fixes);
      await click('button', 'Try again');
      await capture('another try');
    })
  ),
  scene('OpenAI takes too long', [HOPE], async (person) => {
    const { capture, hold, wait } = person;
    await hold(AT.fixes);
    await wait(122_000);
    await capture();
  }),
  scene('an error for all', [HOPE, LETTER], async (person) => {
    const { answer, capture, click, wait } = person;
    answer(AT.fixes, refusal(503));
    await wait(3000);
    await capture('no fix');
    await click('button', 'Try again', { nth: 1 });
    await capture('the second fails again');
    answer(AT.fixes);
    await click('button', 'Try again', { nth: 0 });
    await capture('the first works');
  }),
  scene('the check fails', [HOPE], async (person) => {
    const { answer, capture, click, hold, release, wait } = person;
    await hold(AT.fixes);
    await wait(2000);
    await release(AT.fixes, { again: true });
    answer(AT.fixes, refusal(500));
    await release(AT.fixes);
    await capture('not checked');
    answer(AT.fixes);
    await click('button', 'Try again');
    await capture('checked');
  }),
  scene('the session ends', [HOPE], async (person) => {
    const { capture, chatgpt, wait } = person;
    chatgpt.end();
    await wait(3000);
    await capture();
  }),
  scene('the token expires', [HOPE], shown(), { kept: { expires: 1000 } }),
  scene('asking in a long document', MANY, async (person) => {
    const { capture, click, hold, hover, release } = person;
    await hold(AT.fixes);
    await person.wait(3000);
    await hover('button', 'Suggest fix', { nth: 2 });
    await capture('nothing is asked');
    await click('button', 'Suggest fix', { nth: 2 });
    await click('button', 'Suggest fix', { nth: 0 });
    await capture('two are asked');
    await release(AT.fixes, { again: true });
    await capture('one is checked');
    await release(AT.fixes);
    await capture('two fixes');
    await apply(person, { nth: 0 });
    await capture('one is applied');
  }),
  scene('asking too often in a minute', MANY, async (person) => {
    const { capture, click, wait } = person;
    await wait(2000);
    for (let i = 0; i < 13; i++)
      await click('button', 'Suggest fix', { nth: 0 });
    await capture('the last one waits');
    await wait(60_000);
    await capture('a minute later');
  }),
  scene('opening the app again', [HOPE, LETTER], async (person) => {
    const { capture, restart, wait } = person;
    await wait(3000);
    await capture('the fixes');
    await restart();
    await capture('opened again');
  }),
  scene('opening the app again a month later', [HOPE], async (person) => {
    const { capture, restart, sleep, wait } = person;
    await wait(3000);
    await sleep(31 * 24 * 3_600_000);
    await restart();
    await wait(2000);
    await capture();
  }),
  scene('another model', [HOPE], async (person) => {
    const { capture, click, wait } = person;
    await wait(3000);
    await click('button', 'ChatGPT Settings');
    await click('radio', /^GPT-6.3-Astra/);
    await click('button', 'Save changes');
    await capture('saved');
    await wait(3000);
    await capture('a new fix');
  }),
  scene('switching the fixes off', [HOPE], async (person) => {
    const { capture, click, wait } = person;
    await wait(3000);
    await click('button', 'ChatGPT Settings');
    await click('switch', 'Suggest fixes automatically');
    await click('button', 'Save changes');
    await capture('switched off');
    await click('button', 'ChatGPT Settings');
    await click('switch', 'Suggest fixes automatically');
    await click('button', 'Save changes');
    await wait(3000);
    await capture('switched on again');
  }),
  scene('without the fixes', [HOPE], shown(), { kept: { enabled: false } }),
  scene(
    'signing in',
    [HOPE],
    async (person) => {
      const { capture, chatgpt, click, wait } = person;
      await click('button', 'Connect ChatGPT');
      await chatgpt.allow();
      await wait(3000);
      await capture('nothing is asked before the window is closed');
      await click('button', 'Done');
      await wait(2000);
      await capture('the fix');
    },
    { kept: undefined }
  ),
  scene('beside a rule of one’s own', [HOPE, 'The river is cold.'], shown(), {
    stored: { rules: [customRule('rivers', 'Rivers', matching('/river/g'))] },
  }),
  scene('a heading', [h(2, 'A really good day')], shown()),
  scene('in a quotation', [quote(p(HOPE))], shown(apply)),
  scene(
    'bold words and links stay',
    [
      p(
        'The ',
        marked('letter', 'strong'),
        ' was written by ',
        link('Sam', 'https://sam.example/'),
        '.'
      ),
    ],
    shown(apply)
  ),
  scene(
    'beside code',
    [
      p(
        'We ',
        marked('npm', 'code'),
        ' really use ',
        marked('pnpm', 'code'),
        '.'
      ),
    ],
    shown()
  ),
  scene(
    'a suggestion across code',
    [p('The letter was ', marked('mostly', 'code'), ' written by Sam.'), HOPE],
    shown()
  ),
  ...[
    ['in the dark', { theme: 'dark' }],
    ['with forced colors', { media: { forcedColors: 'active' } }],
    ['with reduced motion', { media: { reducedMotion: 'reduce' } }],
  ].map(([name, more]) =>
    scene(
      name,
      [HOPE, LETTER],
      async (person) => {
        const { capture, hold, release, wait } = person;
        await hold(AT.fixes);
        await wait(2000);
        await capture('drafting');
        await release(AT.fixes);
        await capture('the fixes');
      },
      more
    )
  ),
  scene(
    'in a narrow window',
    [HOPE, LETTER],
    async (person) => {
      const { capture, hold, release, wait } = person;
      await hold(AT.fixes);
      await person.click('button', 'Toggle writing suggestions');
      await wait(2000);
      await capture('drafting');
      await release(AT.fixes);
      await capture('the fixes');
      await apply(person, { nth: 0 });
      await capture('one is applied');
    },
    { size: [700, 700] }
  ),
];
