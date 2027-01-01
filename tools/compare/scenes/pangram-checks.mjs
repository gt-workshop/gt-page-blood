// The checks of Pangram: what is sent of a document and when, which passages are flagged, and what people see when a
// check fails or somebody writes meanwhile.
import {
  bullets,
  code,
  component,
  h,
  image,
  library,
  link,
  marked,
  notes,
  numbers,
  p,
  picture,
  quote,
  rule,
  source,
} from '../documents.mjs';
import { json, refusal } from '../app/openai.mjs';
import { AT, found, says } from '../app/pangram.mjs';
import { withEditor } from '../saved-editor.mjs';

export const covers = [
  'library/pangram.ts',
  'library/pangramCheck.ts',
  'library/pangramPassages.ts',
  'workspace/usePangram.ts',
  'grading/index.ts',
  'grading/document.ts',
  'editor/WritingNotes.tsx',
  'apps/desktop/src/pangram.ts',
  'apps/desktop/src/pangramMcp.ts',
  'apps/desktop/src/pangramRanges.ts',
  'apps/desktop/src/requestLimit.ts',
];

const FLAG = 'A line to flag.';
/** One character more for JavaScript than for Pangram, and a word that GT Page marks itself. */
const TEXT = `🍏 We felt very tired. ${FLAG}`;

/** `blocks` are those of the document after its title. Somebody has signed in and lets Pangram check everything. */
const scene = (
  name,
  blocks,
  play,
  { finds = { [FLAG]: 0.9569 }, polls, form, kept, ...more } = {}
) => ({
  name,
  app: {},
  pangram: { finds, polls, form, kept: { ...kept } },
  stored: { documents: library(notes(...blocks)) },
  play,
  ...more,
});
const isHeld = { holds: [AT.check] };
/** For scenes in which the program itself waits before it asks again or gives up. */
const pauses = {
  native: { needs: 'a pause of its tasks, which takes real time' },
};
const settings = ({ click }) => click('button', 'Pangram Settings');
const sidebar = { in: ['complementary'] };

/** What Pangram may answer at any step. */
const NO_ANSWER = {
  'the account has no credits': refusal(402),
  'the account isn’t allowed to': refusal(403),
  'there are too many requests': refusal(429),
  'the text is too long for Pangram': refusal(413),
  'Pangram refuses the text': refusal(422),
  'Pangram is out of order': refusal(500),
  'Pangram can’t be reached': { down: true },
  'Pangram has moved': {
    status: 302,
    headers: { location: 'https://elsewhere.example' },
  },
  'the answer isn’t JSON': { type: 'application/json', text: 'of no use' },
  'the answer is a page': { type: 'text/html', text: '<p>Hello</p>' },
  'the answer is to another question': json({
    jsonrpc: '2.0',
    id: 99,
    result: {},
  }),
  'Pangram doesn’t understand': says('initialize', {
    error: { code: -32_600, message: 'For nobody to read.' },
  }),
  'Pangram is of another time': says('initialize', {
    result: { protocolVersion: '2024-11-05' },
  }),
  'there is no check': says('tools/list', { result: { tools: [] } }),
  'the check is another one': says('tools/list', {
    result: {
      tools: [
        { name: 'check_for_ai', inputSchema: { properties: { text: {} } } },
      ],
    },
  }),
  'the check has no credits': says('tools/call', {
    result: { isError: true, content: [{ text: 'Insufficient credits' }] },
  }),
  'the check has a limit': says('tools/call', {
    error: { code: -32_000, message: 'Rate limit exceeded' },
  }),
  'the text is too short for the check': found({
    stage: 'STAGE_FAILED',
    error: 'This text is too short.',
  }),
  'the check fails': found({ stage: 'STAGE_FAILED', error: 'No reason.' }),
  'the check has no name': found({ stage: 'STAGE_RUNNING' }),
  'the check finds no passages': found({ windows: [] }),
  'the check is about another text': found({
    text: 'Another text.',
    windows: [{ label: 'Human Written', text: 'Another text.' }],
  }),
};

/** A result with something changed in it. */
const changed =
  (change) =>
  ({ structuredContent }) => ({
    structuredContent: change(structuredContent),
  });
/** The same with something changed in each passage. */
const passages = (change) =>
  changed(({ text, windows, ...more }) => ({
    ...more,
    text,
    windows: windows.map((window) => change(window, text)),
  }));
/** Results that GT Page doesn't trust. */
const NO_RESULT = {
  'a part of the passages is missing': changed((result) => ({
    ...result,
    truncated: true,
  })),
  'the number of passages is wrong': changed((result) => ({
    ...result,
    num_ai_segments: 2,
  })),
  'a passage is somewhere else': passages((window) => ({
    ...window,
    start_index: window.start_index + 1,
  })),
  'a passage has an unknown kind': passages((window) => ({
    ...window,
    label: 'Written by a robot',
  })),
};
/** Other forms in which Pangram may give its result. */
const FORMS = {
  'as a stream': (result, id) => ({
    type: 'text/event-stream',
    text: [
      { jsonrpc: '2.0', method: 'notifications/progress', params: {} },
      { jsonrpc: '2.0', id, result },
    ]
      .map((data) => `event: message\ndata: ${JSON.stringify(data)}\n\n`)
      .join(''),
  }),
  'as a text': ({ structuredContent }) => ({
    content: [
      { type: 'text', text: 'Here it is:' },
      { type: 'text', text: JSON.stringify(structuredContent) },
    ],
  }),
  'with other names': changed(({ text, windows }) => ({
    text,
    segments: windows.map(
      ({ start_index: start, end_index: end, ...window }) => ({
        ...window,
        start,
        end,
      })
    ),
  })),
  'without places': passages(({ label, text, confidence }) => ({
    label,
    text,
    confidence,
  })),
  'without quotes': passages(({ text: _, ...window }) => window),
  'with places as JavaScript counts': passages((window, text) => ({
    ...window,
    start_index: text.indexOf(window.text),
    end_index: text.indexOf(window.text) + window.text.length,
  })),
  'with wider spaces': changed(({ text, windows }) => ({
    text: text.replaceAll('\n', '\n\n'),
    windows: windows.map((window) => ({
      ...window,
      start_index: window.start_index + 1,
      end_index: window.end_index + 1,
    })),
  })),
  'with the number of passages': changed((result) => ({
    ...result,
    num_ai_segments: 1,
    num_ai_assisted_segments: 0,
    num_human_segments: 0,
  })),
};

/** 55 words that GT Page has nothing to say about. */
const walk = (number) =>
  Array.from(
    { length: 5 },
    () => `Group ${number} walked home along the river before it was dark.`
  ).join(' ');
/** A long document, of which only the text around a change is sent. `others` are paragraphs by their number. */
const walks = (others = {}) =>
  Array.from({ length: 30 }, (_, i) => others[i] ?? walk(i));

export const scenes = [
  scene(
    'a flagged passage',
    [TEXT],
    async (person) => {
      const { capture, click, release } = person;
      await capture('checking');
      await release(AT.check);
      await capture('flagged');
      await click('button', /^Likely AI-generated/);
      await capture('chosen');
    },
    isHeld
  ),
  scene('a click on the flagged passage', [TEXT], async (person) => {
    await person.clickText('line');
    await person.capture();
  }),
  // The original's app shows the document in such an editor. There Pangram doesn't check it, and its settings say so. Ours
  // has no browser for an editor, so the one of GT Page opens at once and Pangram checks the document from the start. Both
  // show the same after somebody goes back to the one of GT Page.
  scene(
    'back from an editor of one’s own',
    [TEXT],
    async (person) => {
      const { click, capture } = person;
      await click('button', 'Notes', { in: ['banner'] });
      await click('button', 'Restore default editor', { in: ['banner'] });
      await capture('flagged');
      await settings(person);
      await capture('the settings');
    },
    { stored: { documents: library(notes(TEXT)), ...withEditor() } }
  ),
  scene('the pointer over the flagged passage', [TEXT], async (person) => {
    await person.hoverText('line');
    await person.capture();
  }),
  scene(
    'how certain Pangram is',
    Array.from({ length: 10 }, (_, i) => `Group ${i} left.`),
    undefined,
    {
      finds: {
        'Group 0 left.': 1,
        'Group 1 left.': 0.9995,
        'Group 2 left.': 0.9994,
        'Group 3 left.': 0.5,
        'Group 4 left.': 0,
        'Group 5 left.': 'High',
        'Group 6 left.': 'Medium',
        'Group 7 left.': 'Low',
        'Group 8 left.': undefined,
        'Group 9 left.': { calibrated_confidence: 7, confidence: 'Low' },
      },
      size: [1280, 1200],
    }
  ),
  scene('nothing is flagged', [TEXT], undefined, { finds: {} }),
  scene('the help of a machine isn’t flagged', [TEXT], undefined, {
    finds: { [FLAG]: { label: 'AI-Assisted' } },
  }),
  scene('everything is flagged', [TEXT], undefined, {
    finds: { [`Notes\n${TEXT}`]: 0.9 },
  }),
  scene(
    'over several paragraphs',
    ['It begins here.', 'It goes on.', 'It ends here.'],
    async (person) => {
      await person.capture('flagged');
      await person.click('button', /^Likely AI-generated/);
      await person.capture('chosen');
    },
    { finds: { 'begins here.\nIt goes on.\nIt ends': 0.9 } }
  ),
  scene(
    'passages that touch and overlap',
    ['One line. Another line.', 'The third line. The fourth line.'],
    undefined,
    {
      finds: {
        'One line. ': 0.9,
        'Another line.': 0.9,
        'The third line. The': 0.8,
        'The fourth line.': 0.8,
      },
    }
  ),
  scene('around another suggestion', [TEXT], undefined, {
    finds: { 'We felt very tired.': 0.9 },
  }),
  scene(
    'over links, marks and code',
    [
      p(
        'A ',
        link('line', 'https://example.com'),
        ' to ',
        marked('flag', 'strong'),
        '. Run ',
        marked('npm start', 'code'),
        ' again.'
      ),
    ],
    undefined,
    { finds: { [`${FLAG} Run${' '.repeat(11)}again.`]: 0.9 } }
  ),
  scene(
    'what is sent of everything else',
    [
      h(2, 'A heading'),
      bullets('The first item', FLAG),
      numbers('The second item'),
      quote(p('A quote')),
      code('js', 'const code = true;'),
      rule,
      image(picture(40, 20), 'A river'),
      component('Callout', 'type="tip"', p('Mind the gap.')),
      source('import { Map } from "./map";'),
      p('The end.'),
    ],
    undefined,
    { size: [1280, 1200] }
  ),
  scene('an empty document', [], async (person) => {
    const { capture, clickText, press, type, wait } = person;
    await clickText('Notes', { within: '.ProseMirror', times: 3 });
    await press('Backspace');
    await wait(3000);
    await capture('nothing is asked');
    await type(FLAG);
    await capture('about to ask');
    await wait(2000);
    await capture('flagged');
  }),
  scene('deleting everything', [TEXT], async (person) => {
    const { capture, clickText, press, wait } = person;
    await clickText('tired');
    await press('Mod+a');
    await press('Backspace');
    await wait(3000);
    await capture('deleted');
    await press('Mod+z');
    await capture('back again');
  }),
  scene('writing behind the passage', [TEXT], async (person) => {
    const { capture, clickText, type, wait } = person;
    await clickText(FLAG, { side: 'end' });
    await type(' Yes.', { time: 0 });
    await capture('at once');
    await wait(1000);
    await capture('a moment later');
    await wait(2000);
    await capture('checked again');
  }),
  scene('writing within the passage', [TEXT], async (person) => {
    const { capture, clickText, type, wait } = person;
    await clickText('line', { side: 'end' });
    await type(' or two');
    await capture('a moment later');
    await wait(3000);
    await capture('it isn’t flagged any more');
  }),
  scene(
    'writing while it checks',
    [TEXT],
    async (person) => {
      const { capture, clickText, release, type, wait } = person;
      await clickText(FLAG, { side: 'end' });
      await type(' Yes.');
      await capture('the first check stops');
      await release(AT.check, { again: true });
      await wait(2000);
      await capture('the second check');
      await release(AT.check);
      await capture('flagged');
    },
    isHeld
  ),
  scene('writing on and on', [TEXT], async (person) => {
    const { capture, clickText, type, wait } = person;
    await clickText(FLAG, { side: 'end' });
    for (const word of [' And', ' so', ' on']) await type(word, { time: 1800 });
    await capture('nothing is asked');
    await wait(1000);
    await capture('asked once');
  }),
  scene('undoing a change', [TEXT], async (person) => {
    const { capture, clickText, press, type } = person;
    await clickText(FLAG, { side: 'end' });
    await type('!');
    await press('Mod+z');
    await capture('nothing is asked');
  }),
  scene('undoing a change that was checked', [TEXT], async (person) => {
    const { capture, clickText, press, type, wait } = person;
    await clickText('line', { side: 'end' });
    await type('s', { time: 3000 });
    await press('Mod+z');
    await capture('undone');
    await wait(3000);
    await capture('the answer is known');
  }),
  scene('formatting asks nothing', [TEXT], async (person) => {
    const { capture, press, select, wait } = person;
    await select(FLAG);
    await press('Mod+b');
    await wait(3000);
    await capture();
  }),
  scene('dismissing a flag', [FLAG, 'The end.'], async (person) => {
    const { capture, click, clickText, type, wait } = person;
    await click('button', 'Dismiss comment');
    await capture('dismissed');
    await clickText('The end.', { side: 'end' });
    await type(' Yes.');
    await wait(3000);
    await capture('checked again');
    await clickText('line', { side: 'end' });
    await type(' and');
    await wait(3000);
    await capture('another passage');
  }),
  scene(
    'another document meanwhile',
    [],
    async (person) => {
      const { capture, click, release } = person;
      await click('button', /^Plans/, sidebar);
      await capture('the other document');
      await release(AT.check);
      await capture('the other is checked');
      await click('button', /^Notes/, sidebar);
      await capture('back again');
      await click('button', /^Plans/, sidebar);
      await capture('the answer is known');
    },
    {
      ...isHeld,
      stored: {
        documents: library(notes(TEXT), {
          title: 'Plans',
          content: [p('We have plans.'), p(FLAG)],
        }),
      },
    }
  ),
  ...[
    ['the flagged part', '🍏'],
    ['another part', 'The end.'],
  ].map(([name, text]) =>
    scene(
      `stopping a check after a change in ${name}`,
      [TEXT, 'The end.'],
      async (person) => {
        const { capture, click, clickText, hold, press, type, wait } = person;
        await hold(AT.check);
        await clickText(text, { side: 'start' });
        await type('So ');
        await wait(2000);
        await capture('checking');
        await settings(person);
        await click('button', 'Cancel check');
        await press('Escape');
        await capture('stopped');
      }
    )
  ),
  scene(
    'a check that takes its time',
    [TEXT],
    async (person) => {
      const { capture, wait } = person;
      await capture('not yet');
      await wait(2000);
      await capture('ready');
    },
    { ...pauses, polls: 3 }
  ),
  scene(
    'a check that takes too long',
    [TEXT],
    async (person) => {
      const { capture, wait } = person;
      await wait(118_000);
      await capture('still checking');
      await wait(2000);
      await settings(person);
      await capture('too late');
    },
    { ...pauses, ...isHeld }
  ),
  ...Object.entries(NO_ANSWER).map(([name, answer]) =>
    scene(
      name,
      [TEXT],
      async (person) => {
        person.answer(AT.check, answer);
        await person.release(AT.check);
        await settings(person);
        await person.capture();
      },
      isHeld
    )
  ),
  ...Object.entries(NO_RESULT).map(([name, form]) =>
    scene(
      name,
      [TEXT],
      async (person) => {
        await settings(person);
        await person.capture();
      },
      { form }
    )
  ),
  ...Object.entries(FORMS).map(([name, form]) =>
    scene(`a result ${name}`, [TEXT], undefined, { form })
  ),
  scene(
    'an older kind of Pangram',
    [TEXT],
    async (person) => {
      const older = { protocolVersion: '2025-03-26' };
      person.answer(AT.check, says('initialize', { result: older }));
      await person.release(AT.check);
      await person.capture();
    },
    isHeld
  ),
  scene('an error after a change', [TEXT], async (person) => {
    const { answer, capture, clickText, press, type, wait } = person;
    answer(AT.check, refusal(500));
    await clickText('🍏', { side: 'start' });
    await type('So ');
    await wait(3000);
    await capture('nothing tells it');
    await settings(person);
    await capture('the settings');
    answer(AT.check);
    await press('Escape');
    await clickText('So', { within: '.ProseMirror', side: 'start' });
    await type('And ');
    await wait(3000);
    await capture('the next one works');
  }),
  scene(
    'a broken character',
    ['Half \ud83d a character.'],
    async (person) => {
      await settings(person);
      await person.capture();
    },
    {
      native: {
        differs:
          'Text in the app can’t hold half of a character. So there is a replacement sign instead, and Pangram can check it.',
      },
    }
  ),
  scene(
    'a text that is too long',
    Array.from({ length: 50 }, (_, i) => `${walk(i)} `.repeat(15)),
    async (person) => {
      await settings(person);
      await person.capture();
    }
  ),
  scene('more than 24 checks in a minute', [TEXT], async (person) => {
    const { capture, clickText, type, wait } = person;
    await clickText(FLAG, { side: 'end' });
    for (let i = 0; i < 24; i++) await type('!', { time: 2100 });
    await capture('the next one waits');
    await wait(8000);
    await capture('checked');
  }),
  scene('the token is about to expire', [TEXT], undefined, {
    kept: { expires: 30_000 },
  }),
  scene(
    'the token can’t be renewed',
    [TEXT],
    async (person) => {
      const { capture, click, pangram, release } = person;
      pangram.end();
      await release(AT.token);
      await capture('signed out');
      await click('button', 'Connect Pangram');
      await capture('signing in again');
    },
    { holds: [AT.token], kept: { expires: -1000 } }
  ),
  scene(
    'Pangram is out of order when the token expires',
    [TEXT],
    async (person) => {
      person.answer(AT.token, refusal(503));
      await person.release(AT.token);
      await settings(person);
      await person.capture();
    },
    { holds: [AT.token], kept: { expires: -1000 } }
  ),
  scene(
    'the session has ended',
    [TEXT],
    async (person) => {
      const { capture, pangram, release } = person;
      pangram.end();
      await release(AT.check);
      await capture();
    },
    isHeld
  ),
  scene('a change in a long document', walks({ 0: FLAG }), async (person) => {
    const { capture, clickText, hold, release, type, wait } = person;
    await hold(AT.check);
    await clickText('Group 12 walked', { side: 'start' });
    await type('Soon ');
    await capture('a moment later');
    await wait(2000);
    await capture('checking');
    await release(AT.check);
    await capture('checked');
  }),
  scene(
    'a change at the end of a long document',
    walks({ 0: FLAG }),
    async (person) => {
      const { capture, press, type, wait } = person;
      await person.clickText('A line');
      await press('Mod+ArrowDown');
      await type(' So.');
      await wait(2000);
      await capture();
    }
  ),
  scene(
    'a change in the flagged part of a long document',
    walks({ 15: `${FLAG} ${walk(15)}` }),
    async (person) => {
      const { capture, clickText, type, wait } = person;
      await clickText('Group 15 walked', { side: 'start' });
      await type('Soon ');
      await capture('a moment later');
      await wait(2000);
      await capture('flagged again');
      await clickText('A line', { side: 'end' });
      await type('s');
      await wait(3000);
      await capture('not flagged any more');
    }
  ),
  scene(
    'deleting a paragraph of a long document',
    walks({ 28: FLAG }),
    async (person) => {
      const { capture, clickText, press, wait } = person;
      await clickText('Group 3 walked', { times: 3 });
      await press('Backspace', { times: 2 });
      await capture('a moment later');
      await wait(2000);
      await capture('the flag has moved');
    }
  ),
  scene(
    'a flag that runs through the change',
    walks({
      14: 'It begins in this line.',
      15: 'It goes on.',
      16: 'It ends in this line.',
    }),
    async (person) => {
      const { capture, clickText, pangram, type, wait } = person;
      await capture('one passage');
      pangram.finds = { 'It goes on and on.': 0.7 };
      await clickText('goes on', { side: 'end' });
      await type(' and on');
      await wait(2000);
      await capture('joined again');
      pangram.finds = {};
      await type(' and on');
      await wait(3000);
      await capture('two parts are left');
    },
    { finds: { 'begins in this line.\nIt goes on.\nIt ends in': 0.9 } }
  ),
  scene(
    'an error in a long document',
    walks({ 0: FLAG, 12: `${FLAG} ${walk(12)}` }),
    async (person) => {
      const { answer, capture, clickText, type, wait } = person;
      answer(AT.check, refusal(503));
      await clickText('Group 12 walked', { side: 'start' });
      await type('Soon ');
      await wait(3000);
      await capture();
    }
  ),
  scene('together with fixes of ChatGPT', [TEXT], async (person) => {
    await person.wait(3000);
    await person.capture();
  }),
  scene('in the dark', [TEXT], undefined, { theme: 'dark' }),
  scene('with forced colors', [TEXT], undefined, {
    media: { forcedColors: 'active' },
  }),
  scene(
    'in a narrow window',
    [TEXT],
    async (person) => {
      const { capture, click, release } = person;
      await capture('checking');
      await click('button', 'Toggle writing suggestions');
      await capture('the suggestions are open');
      await release(AT.check);
      await capture('flagged');
    },
    { ...isHeld, size: [420, 700] }
  ),
].map((one) =>
  one.name === 'together with fixes of ChatGPT'
    ? { ...one, chatgpt: { kept: {}, fixes: { very: '' } } }
    : one
);
