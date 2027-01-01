import { few, library, p, title } from '../documents.mjs';

export const covers = [
  'src/library/documents.ts',
  'src/library/documentName.ts',
  'src/workspace/Workspace.tsx',
  'src/editor/markdown.ts',
];

/** Opens a file from the file menu. */
const open = async ({ bring, click }, name, content) => {
  bring({
    name,
    ...(typeof content === 'string' ? { text: content } : { bytes: content }),
  });
  await click('button', /^Letter to Ada/, { in: ['banner'] });
  await click('button', 'Import document');
};
const one = (name, file, content) => ({
  name,
  stored: { documents: few() },
  async play({ capture, ...person }) {
    await open(person, file, content);
    await capture();
  },
});
const backup = (more) =>
  JSON.stringify({
    ...library({
      title: 'Saved plans',
      content: [title('Plans'), p('Dig the beds.')],
    })[0],
    ...more,
  });

export const scenes = [
  one('Markdown', 'rivers.md', '# Rivers\n\nThe river was **high**.\n'),
  one('Markdown with a long ending', 'Rivers.MARKDOWN', '# Rivers\n'),
  one(
    'MDX',
    'guide.mdx',
    "import { Note } from './note';\n\n# Guide\n\n<Note>\n  Mind the gap.\n</Note>\n"
  ),
  one('text', 'notes.txt', 'One\n\n  Two *stars*\r\nThree'),
  one('a file without an ending', 'README', '# Not a heading'),
  one('an empty file', 'empty.md', ''),
  one('a copy of its own kind', 'plans.json', backup()),
  one(
    'an old copy, whose title is not in the text',
    'plans.json',
    backup({ formatVersion: undefined })
  ),
  one('a copy from the future', 'plans.json', backup({ formatVersion: 9 })),
  one(
    'a copy with an unknown block',
    'plans.json',
    backup({
      content: { type: 'doc', content: [{ type: 'river', content: [] }] },
    })
  ),
  one('JSON of another kind', 'package.json', '{ "name": "river" }'),
  one('broken JSON', 'plans.json', '{ "title": '),
  one('broken MDX', 'guide.mdx', '<Note>\n\nText {'),
  one('Markdown that only looks like MDX', 'guide.md', 'Use <Note and {this}.'),
  one('Markdown with components', 'guide.md', '<Note>Mind the gap.</Note>\n'),
  one('a file with a mark at its start', 'rivers.md', '\uFEFF# Rivers\n'),
  one(
    'signs of other languages',
    '川と海.md',
    '# 川\n\nمرحبا بالعالم\n\n👩‍👩‍👧 naïve Ελλάδα\n'
  ),
  one('bytes that are not text', 'rivers.md', [35, 32, 255, 254, 65]),
  {
    name: 'nothing is chosen',
    stored: { documents: few() },
    async play({ bring, click, capture }) {
      bring();
      await click('button', /^Letter to Ada/, { in: ['banner'] });
      await click('button', 'Import document');
      await capture();
    },
  },
  {
    name: 'the same file twice',
    stored: { documents: few() },
    async play({ capture, click, ...person }) {
      await open({ ...person, click }, 'rivers.md', '# Rivers\n');
      await click('button', 'Letter to Ada · GT Page document');
      await open({ ...person, click }, 'rivers.md', '# Rivers\n');
      await capture();
    },
  },
];
