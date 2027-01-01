import { code, library, mdx, p, source } from '../documents.mjs';

export const covers = [
  'src/grading/fences.ts',
  'src/grading/values.ts',
  'src/grading/yaml.ts',
  'src/grading/projection.ts',
  'src/grading/document.ts',
];

const JSON_TEXT = `{
  "very": "The letter was written by the keeper.",
  "path": "/very/long/path.md",
  "url": "https://example.com/very",
  "word": "very",
  "quoted": "It was \\"very\\" cold.",
  "lines": "It was very cold.\\nThe boats moved slowly.",
  "list": ["Perhaps it rains.", 1, null, true],
  "deep": { "text": "As a matter of fact, it rained." }
}`;
const YAML_TEXT = `# It was very cold.
very: The letter was written by the keeper.
plain: very
single: 'It was very cold.'
double: "The boats moved slowly."
block: |
  Perhaps it rains.
  It was very cold.
folded: >
  The letter was
  written by the keeper.
list:
  - As a matter of fact, it rained.
  - 12
`;
const FRONT = `---
title: The letter was written by the keeper
draft: true
---`;

export const scenes = [
  {
    name: 'the values of JSON are checked',
    stored: { documents: library({ content: [code('json', JSON_TEXT)] }) },
    async play({ clickText, capture }) {
      await capture('at rest');
      await clickText('was written');
      await capture('a note in it');
    },
  },
  {
    name: 'the values of YAML are checked',
    stored: { documents: library({ content: [code('yaml', YAML_TEXT)] }) },
  },
  {
    name: 'the front of a file is checked',
    stored: {
      documents: library({
        title: 'guide.mdx',
        importFormat: 'mdx',
        content: mdx(
          source(FRONT),
          p('It was very cold.'),
          source("import { Very } from './very'"),
          source('| It was very cold | Perhaps |\n| - | - |\n| 1 | 2 |')
        ),
      }),
    },
  },
  {
    name: 'data that is broken is left alone',
    stored: {
      documents: library({
        content: [
          code('json', '{ "a": "It was very cold."'),
          code('json', '{ "a": "It was very cold.", }'),
          code('yaml', 'a: "It was very cold.\nb: c'),
          p('It was very cold.'),
        ],
      }),
    },
  },
  {
    name: 'data is written',
    stored: {
      documents: library({
        content: [code('json', '{ "a": "It was cold." }'), p('.')],
      }),
    },
    async play({ clickText, type, press, capture }) {
      await clickText('was ', { side: 'end' });
      await type('very ');
      await capture('a value');
      await press('Mod+ArrowRight');
      await press('Backspace');
      await capture('without its end');
    },
  },
  {
    name: 'text and code in other languages',
    stored: {
      documents: library({
        content: [
          code('md', 'It was **very** cold.'),
          code('text', 'It was very cold.'),
          code('river', 'It was very cold.'),
          code('python', '# It was very cold.'),
          code('toml', 'a = "It was very cold."'),
          code('yml', 'a: It was very cold.'),
        ],
      }),
    },
  },
  {
    name: 'values in Japanese',
    stored: {
      documents: library({
        content: [
          code('json', '{ "題名": "川は今朝とても高かった。", "b": "川" }'),
        ],
      }),
    },
  },
];
