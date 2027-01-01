// The menu above the app's window: a new document, and one from a file. The app reads the file itself, so the page only
// gets its name and its text.
import { connect, remembered, repo } from '../app/github.mjs';
import { few, library, p, title } from '../documents.mjs';
import { file, line, openInApp } from '../google.mjs';
import { tell } from '../page/app.mjs';

export const covers = [
  'workspace/fileMenu.ts',
  'workspace/Workspace.tsx',
  'library/documents.ts',
  'apps/desktop/src/menu.ts',
  'apps/desktop/src/preload.ts',
];

const scene = (name, play, more) => ({
  name,
  app: {},
  stored: { documents: few() },
  play,
  ...more,
});
const create = (person) => tell(person, 'menu', { type: 'new' });
const bring = (person, name, text) =>
  tell(person, 'menu', { type: 'import', name, text });
const rivers = file('river', 'Rivers', [
  line('Rivers', { style: 'HEADING_1' }),
  line('The boats stayed in.'),
]);
const manual = repo('ada/manual', { 'docs/setup.md': '# Setup\n' });
const PAGE = 'https://rivers.example/guide.md';

const FILES = {
  Markdown: ['rivers.md', '# Rivers\n\nThe river was **high**.\n'],
  MDX: ['guide.mdx', '# Guide\n\n<Note>\n  Mind the gap.\n</Note>\n'],
  text: ['notes.txt', 'One\n\n  Two *stars*\r\nThree'],
  'a copy of its own kind': [
    'plans.json',
    JSON.stringify(
      library({
        title: 'Saved plans',
        content: [title('Plans'), p('Dig the beds.')],
      })[0]
    ),
  ],
  'something else': ['package.json', '{ "name": "river" }'],
  'an empty file': ['empty.md', ''],
};

export const scenes = [
  scene('a new document', async (person) => {
    const { capture, type } = person;
    await create(person);
    await capture('empty');
    await type('Beans');
    await capture('written');
  }),
  scene('a new document in the middle of a word', async (person) => {
    const { capture, click, clickText, type } = person;
    await clickText('stayed in.', { side: 'end' });
    await type(' It rai', { time: 0 });
    await create(person);
    await capture('a new one');
    await click('button', /^Letter to Ada/, { in: ['complementary'] });
    await capture('what was written is there');
  }),
  ...Object.entries(FILES).map(([name, [path, text]]) =>
    scene(`from a file: ${name}`, async (person) => {
      await bring(person, path, text);
      await person.capture();
    })
  ),
  scene('while a menu is open', async (person) => {
    const { capture, click } = person;
    await click('button', /^Letter to Ada/, { in: ['banner'] });
    await create(person);
    await capture();
  }),
  scene('nothing happens while Settings are open', async (person) => {
    const { capture, click, press } = person;
    await click('button', 'Settings');
    await create(person);
    await bring(person, ...FILES.Markdown);
    await capture('as before');
    await press('Escape');
    await create(person);
    await capture('afterwards');
  }),
  scene(
    'nothing happens while Google signs in',
    async (person) => {
      await person.click('button', 'Connect Google Docs');
      await create(person);
      await person.capture();
    },
    { google: {} }
  ),
  scene(
    'nothing happens while GitHub signs in',
    async (person) => {
      await person.click('button', 'Connect GitHub');
      await create(person);
      await person.capture();
    },
    { github: { repos: [] } }
  ),
  scene(
    'nothing happens while a link opens',
    async (person) => {
      const { capture, clickText, paste, release } = person;
      await clickText('Dear Ada,');
      await paste(PAGE);
      await create(person);
      await capture('the link is on its way');
      await release(PAGE);
      await capture('the link is open');
    },
    { sites: { [PAGE]: '# Guide\n' }, holds: [PAGE] }
  ),
  scene(
    'a document of Google is open',
    async (person) => {
      await openInApp(person, 'river');
      await create(person);
      await person.capture();
    },
    { google: { files: [rivers] } }
  ),
  scene(
    'a comment in a document of Google isn’t posted yet',
    async (person) => {
      const { capture, click, select, type } = person;
      await openInApp(person, 'river');
      await select('boats');
      await click('button', 'Add comment', { in: ['banner'] });
      await type('All of them?');
      await create(person);
      await capture();
    },
    { google: { files: [rivers] } }
  ),
  scene(
    'a file of a repository is open',
    async (person) => {
      const { capture, click } = person;
      await connect(person);
      await click('radio', 'docs/setup.md');
      await click('button', 'Open file');
      await create(person);
      await capture();
    },
    {
      github: { repos: [manual] },
      stored: {
        documents: few(),
        settings: { 'github-ada': remembered(manual) },
      },
    }
  ),
  scene(
    'in a small window',
    async (person) => {
      const { capture } = person;
      await create(person);
      await capture('a new one');
      await bring(person, ...FILES.Markdown);
      await capture('from a file');
    },
    { size: [420, 360] }
  ),
];
