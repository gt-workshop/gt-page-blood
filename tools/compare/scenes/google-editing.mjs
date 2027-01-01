// Writing in Google documents: what is saved and when, what others write meanwhile, and what can go wrong.
import { few } from '../documents.mjs';
import {
  AT,
  begin,
  chip,
  file,
  grid,
  json,
  line,
  refusal,
  run,
  tab,
} from '../google.mjs';

export const covers = [
  'library/googleSession.ts',
  'library/googleWrite.ts',
  'library/googleMerge.ts',
  'library/googlePoll.ts',
  'workspace/useGoogleDocs.ts',
  'workspace/GoogleDocs.tsx',
  'editor/linked.ts',
  'editor/textChanges.ts',
];

const stored = { documents: few() };
const lines = [
  line('Rivers', { style: 'HEADING_1' }),
  line('The river was high in March.'),
  line('The boats stayed in.'),
  line('Nobody went out for a week.'),
];
const rivers = file('river', 'Rivers', lines);
const scene = begin([rivers], stored);
/** Writes after the third line, without letting more time pass. */
async function write(person, text = ' Wet') {
  await person.clickText('stayed in.', { side: 'end' });
  // Otherwise it is saved in the very millisecond in which GT Page looks for news, and nobody can say what comes first.
  await person.wait(10);
  await person.type(text, { time: 0 });
}
/** Google's answer to what was written for a version that isn't the latest. */
const outdated = refusal(
  400,
  'The required revision ID does not match the latest revision.'
);
/** Writes over the words that another person changes at the same moment. */
async function changeTheSame(person) {
  await person.select('boats stayed in');
  person.google.remove('river', 'boats');
  person.google.insert('river', 'ferries', ' stayed');
  await person.type('ships were out', { time: 0 });
  await person.wait(2500);
}
const menu = ({ click }) => click('button', 'Rivers', { in: ['banner'] });
/** Asks for another document in the settings. */
async function recent({ click }) {
  await click('button', 'Google Docs Settings');
  await click('button', 'Recent Google Docs', { in: ['dialog'] });
}

export const scenes = [
  scene('what is written is saved', async (person) => {
    await write(person);
    await person.capture('right after the last key');
    await person.wait(300);
    await person.capture('a moment later');
    await person.wait(1500);
    await person.capture('saved');
  }),
  scene('someone writes for a while', async (person) => {
    await person.clickText('stayed in.', { side: 'end' });
    for (const letter of ' All of them did.')
      await person.type(letter, { time: 220 });
    await person.capture('while it goes on');
    await person.wait(2000);
    await person.capture('at the end');
  }),
  scene('saving with the keyboard', async (person) => {
    await write(person);
    await person.press('Mod+s', { time: 0 });
    await person.capture();
  }),
  scene('the looks of words', async (person) => {
    await person.select('boats');
    for (const keys of ['Mod+b', 'Mod+i', 'Mod+u']) await person.press(keys);
    await person.click('button', 'Strikethrough');
    await person.capture('marked');
    await person.click('button', 'Increase font size');
    await person.wait(1500);
    await person.capture('larger');
    await person.press('Mod+b');
    await person.wait(1500);
    await person.capture('not bold any more');
  }),
  scene('a link', async (person) => {
    await person.select('boats');
    await person.press('Mod+k');
    await person.type('https://example.com/boats');
    await person.press('Enter');
    await person.wait(1500);
    await person.capture('made');
    await person.clickText('stayed in.', { side: 'end' });
    await person.type(' https://example.com ');
    await person.wait(1500);
    await person.capture('written out');
  }),
  scene('the styles of lines', async (person) => {
    await person.select('The boats stayed in.');
    await person.click('combobox', 'Text style');
    await person.capture('the styles');
    await person.click('option', 'Heading 2');
    await person.wait(1500);
    await person.capture('a heading');
    await person.click('button', 'Bulleted list');
    await person.wait(1500);
    await person.capture('a point');
  }),
  scene('lists', async (person) => {
    await person.select('The boats', 'a week.');
    await person.click('button', 'Numbered list');
    await person.wait(1500);
    await person.capture('steps');
    await person.click('button', 'Numbered list');
    await person.wait(1500);
    await person.capture('lines again');
    await person.clickText('stayed in.', { side: 'end' });
    await person.type('\n- Oars\nSails\n');
    await person.wait(1500);
    await person.capture('written as a list');
  }),
  scene('lines are split and joined', async (person) => {
    await person.clickText('stayed', { side: 'start' });
    await person.press('Enter');
    await person.wait(1500);
    await person.capture('split');
    await person.press('Backspace');
    await person.wait(1500);
    await person.capture('joined');
    await person.clickText('a week.', { side: 'end' });
    await person.type('\nThen it fell.');
    await person.wait(1500);
    await person.capture('a new last line');
  }),
  scene('undoing what is saved', async (person) => {
    await write(person);
    await person.wait(2000);
    await person.press('Mod+z');
    await person.wait(1500);
    await person.capture('undone');
    await person.press('Shift+Mod+z');
    await person.wait(1500);
    await person.capture('done again');
  }),
  scene(
    'a table',
    async (person) => {
      await person.clickText('75 km', { side: 'end' });
      await person.type(' long');
      await person.press('Enter');
      await person.type('And deep');
      await person.wait(1500);
      await person.capture('written in a cell');
      await person.press('Tab');
      await person.type('!');
      await person.wait(1500);
      await person.capture('after Tab');
    },
    {
      files: [
        file('river', 'Rivers', [
          line('Before it.'),
          grid(['Name', 'Length'], ['Dart', '75 km']),
          line('After it.'),
        ]),
      ],
    }
  ),
  scene(
    'lines that are protected',
    async (person) => {
      await person.clickText('With a', { side: 'start' });
      await person.type('Now ');
      await person.wait(1500);
      await person.capture('cannot be saved');
      await person.press('Mod+z');
      await person.wait(1500);
      await person.capture('undone');
      await person.clickText('Below it.', { side: 'end' });
      await person.type(' Saved.');
      await person.wait(1500);
      await person.capture('another line');
    },
    {
      files: [
        file('river', 'Rivers', [
          line(['With a map: ', chip('richLink', {}), '.']),
          line([run('Suggested', {}, { inserted: 's1' }), ' by someone.']),
          line('Below it.'),
        ]),
      ],
    }
  ),
  scene('Markdown is pasted', async (person) => {
    await person.clickText('a week.', { side: 'end' });
    await person.press('Enter');
    await person.paste({
      text: '## Boats\n\nSome **large** ones:\n\n- Dart\n- Avon\n',
    });
    await person.wait(1500);
    await person.capture();
  }),
  scene('what Google has no place for is pasted', async (person) => {
    await person.clickText('a week.', { side: 'end' });
    await person.press('Enter');
    await person.paste({
      html: '<table><tr><td>Dart</td></tr></table><p>A line<br>that is broken</p>',
      text: 'Dart',
    });
    await person.wait(1500);
    await person.capture();
  }),
  // Elsewhere these addresses open what is behind them.
  scene('addresses are pasted, and stay in the document', async (person) => {
    await person.clickText('a week.', { side: 'end' });
    await person.press('Enter');
    await person.paste('https://docs.google.com/document/d/other/edit?tab=t.0');
    await person.capture('one of a document in Google Docs');
    await person.press('Enter');
    await person.paste('https://example.com/rivers.md');
    await person.select('boats');
    await person.paste('https://github.com/ada/rivers/blob/main/docs/boats.md');
    await person.capture('one of a file, and one over a word');
    await person.wait(1500);
    await person.capture('saved');
  }),
  scene('someone else writes', async (person) => {
    await person.clickText('stayed in.', { side: 'end' });
    person.google.insert('river', 'very ', 'high');
    await person.wait(1000);
    await person.capture('marked for a while');
    await person.wait(3000);
    await person.capture('not marked any more');
    person.google.remove('river', 'very ');
    person.google.insert('river', 'Large ', 'boats');
    await person.wait(1000);
    await person.capture('in two places');
  }),
  scene('someone else writes and nothing is marked', async (person) => {
    await menu(person);
    await person.click('button', 'Highlight incoming edits');
    person.google.insert('river', 'very ', 'high');
    await person.wait(1000);
    await person.capture();
  }),
  scene('someone else adds and removes lines', async (person) => {
    await person.clickText('stayed in.', { side: 'end' });
    person.google.insert('river', 'It rained.\n', 'The river');
    await person.wait(1000);
    await person.capture('one more');
    person.google.remove('river', 'The boats stayed in.');
    await person.wait(1000);
    await person.capture('the line with the caret is empty');
  }),
  scene('two people write in different lines', async (person) => {
    await write(person);
    person.google.insert('river', 'very ', 'high');
    await person.wait(2500);
    await person.capture();
  }),
  scene('two people write in the same line', async (person) => {
    await write(person);
    person.google.insert('river', 'small ', 'boats');
    await person.wait(2500);
    await person.capture();
  }),
  scene('two people change the same words', async (person) => {
    await changeTheSame(person);
    await person.capture('both are in the line');
  }),
  scene(
    'two people change the same words and Google refuses',
    async (person) => {
      person.answer(/batchUpdate/, outdated);
      await changeTheSame(person);
      await person.capture('the message');
      await menu(person);
      await person.capture('its menu');
      await person.press('Escape');
      await person.click('button', 'Discard edits', { in: ['alert'] });
      await person.capture('asks first');
      await person.press('Escape');
      await person.click('button', 'Make a local copy', { in: ['alert'] });
      await person.capture('a copy on this device');
    }
  ),
  scene(
    'two people change the same words of a file that may not be copied',
    async (person) => {
      person.answer(/batchUpdate/, outdated);
      await changeTheSame(person);
      await person.capture('the message');
      person.answer(/batchUpdate/);
      await person.click('button', 'Discard edits', { in: ['alert'] });
      await person.click('button', 'Discard edits', { in: ['alertdialog'] });
      await person.capture('discarded');
      await person.press('Mod+z');
      await person.capture('undoing does nothing');
    },
    { files: [{ ...rivers, can: { ...rivers.can, copy: false } }] }
  ),
  scene(
    'another document is opened while two people have changed the same words',
    async (person) => {
      person.answer(/batchUpdate/, outdated);
      await changeTheSame(person);
      await recent(person);
      await person.capture('the settings say why not');
      await person.click('button', 'Done', { in: ['dialog'] });
      await person.capture('closed again');
    }
  ),
  scene(
    'two people change the same words while nothing arrives',
    async (person) => {
      person.answer(/batchUpdate/, { down: true });
      await changeTheSame(person);
      await person.capture('the message');
      await recent(person);
      await person.capture('the settings say why not');
    }
  ),
  scene('Google refuses what was written', async (person) => {
    person.answer(/batchUpdate/, refusal(400));
    await write(person);
    await person.wait(2000);
    await person.capture('the message');
    person.answer(/batchUpdate/);
    await person.type('!');
    await person.wait(2000);
    await person.capture('after the next letter');
  }),
  scene('what Google refuses is taken back meanwhile', async (person) => {
    await person.hold(/batchUpdate/);
    await write(person);
    await person.wait(500);
    await person.press('Mod+z');
    person.answer(/batchUpdate/, refusal(400));
    await person.release(/batchUpdate/);
    await person.wait(2000);
    await person.capture();
  }),
  scene('an answer is lost', async (person) => {
    const { google } = person;
    person.answer(/batchUpdate/, (request) => {
      google.sites[AT.docs](request);
      return { down: true };
    });
    await write(person);
    await person.wait(1000);
    await person.capture('was it saved?');
    person.answer(/batchUpdate/);
    await person.wait(8000);
    await person.capture('it was');
  }),
  scene('edits are discarded from the menu', async (person) => {
    await person.hold(AT.docs);
    await write(person, ' Wet.');
    await person.wait(200);
    await menu(person);
    await person.capture('while it is saving');
    await person.press('Escape');
    person.answer(AT.docs, refusal(500));
    await person.release(AT.docs);
    await menu(person);
    await person.capture('after that failed');
    await person.click('button', 'Discard edits', { in: ['banner'] });
    await person.capture('asks first');
    person.answer(AT.docs);
    await person.click('button', 'Discard edits', { in: ['alertdialog'] });
    await person.wait(1500);
    await person.capture('discarded');
  }),
  scene('Google cannot be reached', async (person) => {
    person.answer(AT.docs, { down: true });
    await write(person);
    await person.wait(1500);
    await person.capture('says so');
    await person.click('button', 'Try again');
    await person.capture('still not');
    person.answer(AT.docs);
    await person.click('button', 'Try again');
    await person.wait(1500);
    await person.capture('saved');
  }),
  scene('Google is out of order for a while', async (person) => {
    person.answer(AT.docs, refusal(503));
    await person.wait(1000);
    await person.capture('nothing was written');
    person.answer(AT.docs);
    await person.wait(7000);
    await person.capture('it tried again by itself');
  }),
  scene('Google limits the questions', async (person) => {
    await write(person);
    person.answer(AT.docs, refusal(429));
    await person.wait(1000);
    await person.capture('says so');
    person.answer(AT.docs);
    await person.wait(30_000);
    await person.capture('half a minute later');
    await person.wait(31_000);
    await person.capture('a minute later');
  }),
  scene('the browser goes offline', async (person) => {
    // Made-up servers would answer even now.
    for (const at of [AT.docs, AT.drive]) person.answer(at, { down: true });
    await person.connect(false);
    await write(person);
    await person.wait(1500);
    await person.capture('offline');
    for (const at of [AT.docs, AT.drive]) person.answer(at);
    await person.connect(true);
    await person.wait(2500);
    await person.capture('online');
  }),
  scene('editing is not allowed any more', async (person) => {
    await person.hold(AT.docs);
    await write(person);
    const [found] = person.google.files;
    found.can = { ...found.can, edit: false };
    await person.release(AT.docs);
    await person.wait(4000);
    await person.capture('with edits');
  }),
  scene('the document is locked', async (person) => {
    const [found] = person.google.files;
    await write(person);
    found.can = { ...found.can, write: false };
    await person.wait(1500);
    await person.capture('refused');
    await person.wait(8000);
    await person.capture('with edits');
    found.can = { ...found.can, write: true };
    await person.wait(8000);
    await person.capture('open again');
  }),
  scene('reading is not allowed any more', async (person) => {
    for (const at of [AT.docs, AT.drive]) person.answer(at, refusal(403));
    await person.wait(4000);
    await person.capture('without edits');
    await person.click('button', 'Dismiss', { in: ['alert'] });
    await person.capture('closed');
  }),
  scene('the document is deleted', async (person) => {
    await write(person);
    for (const at of [AT.docs, AT.drive]) person.answer(at, refusal(404));
    await person.wait(4000);
    await person.capture();
  }),
  scene('the session ends', async (person) => {
    await write(person);
    for (const at of [AT.docs, AT.drive]) person.answer(at, refusal(401));
    await person.wait(1500);
    await person.capture('with edits');
    await menu(person);
    await person.capture('its menu');
    await person.press('Escape');
    for (const at of [AT.docs, AT.drive]) person.answer(at);
    await person.click('button', 'Reconnect Google', { in: ['alert'] });
    await person.wait(1500);
    await person.capture('signed in again');
  }),
  scene(
    'the session runs out',
    async (person) => {
      await person.wait(5000);
      await person.capture();
    },
    {
      sites: {
        [AT.consent]: json({
          access_token: 'test-token',
          expires_in: 5,
          scope: 'https://www.googleapis.com/auth/drive.file',
        }),
      },
    }
  ),
  scene('another document is opened while it is saving', async (person) => {
    await write(person);
    await person.hold(AT.docs);
    await person.wait(500);
    await person.click('button', 'Groceries · GT Page document');
    await person.capture('waits');
    await person.release(AT.docs);
    await person.wait(1500);
    await person.capture('the other one');
  }),
  scene('another document is opened but it cannot be saved', async (person) => {
    await write(person);
    person.answer(AT.docs, refusal(500));
    await person.click('button', 'Groceries · GT Page document');
    await person.wait(1000);
    await person.capture('stays');
  }),
  scene(
    'another tab is opened while it is saving',
    async (person) => {
      await write(person);
      await person.click('button', 'The sea');
      await person.wait(1500);
      await person.capture();
    },
    {
      files: [
        file('river', 'Rivers', [
          tab('t.1', 'The river', lines),
          tab('t.2', 'The sea', [line('The sea was calm.')]),
        ]),
      ],
    }
  ),
  scene(
    'someone else changes the tabs',
    async (person) => {
      const [found] = person.google.files;
      found.title = 'Waters';
      found.tabs.push(tab('t.3', 'The lake', [line('The lake was cold.')]));
      found.changes.push([]);
      found.version++;
      await person.wait(4000);
      await person.capture('a new name and one more tab');
      found.tabs.shift();
      found.changes.push([]);
      await person.wait(1000);
      await person.capture('the open one is gone');
    },
    {
      files: [
        file('river', 'Rivers', [
          tab('t.1', 'The river', lines),
          tab('t.2', 'The sea', [line('The sea was calm.')]),
        ]),
      ],
    }
  ),
  scene(
    'writing notes',
    async (person) => {
      const notes = { in: ['region', 'Suggestions'] };
      await person.click('button', /utilize/, notes);
      await person.capture('one is chosen');
      await person.click('button', 'Dismiss comment', { ...notes, nth: 0 });
      await person.capture('one is gone');
      await person.select('in order to');
      await person.type('to');
      await person.wait(1500);
      await person.capture('one is out of date');
    },
    {
      files: [
        file('river', 'Rivers', [
          line('We utilize the boats in order to cross the river.'),
        ]),
      ],
    }
  ),
  scene(
    'a message on a phone',
    async (person) => {
      person.answer(AT.docs, { down: true });
      await write(person);
      await person.wait(1500);
      await person.capture();
    },
    { phone: true }
  ),
  scene(
    'a message in the dark',
    async (person) => {
      person.answer(AT.docs, { down: true });
      await write(person);
      await person.wait(1500);
      await person.capture();
    },
    { theme: 'dark' }
  ),
  scene('an answer that says nothing', async (person) => {
    await write(person);
    person.answer(/batchUpdate/, json({}));
    await person.wait(3000);
    await person.capture();
  }),
];
