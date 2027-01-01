import { bullets, code, h, library, p, quote } from '../documents.mjs';

export const covers = [
  'src/editor/codeBlocks.ts',
  'src/editor/codeHighlight.ts',
  'src/workspace/highlightCode.ts',
  'src/workspace/syntax.ts',
  'src/workspace/syntax.worker.ts',
  'src/grading/fences.ts',
];

const samples = {
  js: '// A river\nconst river = { name: "Glomma", length: 621 };\nexport default () => `${river.name}: ${river.length}`;',
  ts: 'type River = { name: string; length?: number };\nconst all: River[] = [];',
  tsx: 'export const River = ({ name }: { name: string }) => <b className="river">{name}</b>;',
  html: '<!doctype html>\n<p class="river">Glomma &amp; Lågen</p>',
  css: '.river {\n  color: #08f;\n  width: calc(100% - 2px);\n}',
  json: '{ "name": "Glomma", "length": 621, "dry": false }',
  python:
    'def river(name: str) -> int:\n    """How long it is."""\n    return 621  # km',
  rust: 'fn main() {\n    println!("{}", 621_u32);\n}',
  bash: 'for river in *.txt; do\n  echo "$river" | wc -l\ndone',
  sql: "SELECT name FROM rivers WHERE length > 600 AND country = 'NO';",
  yaml: 'river:\n  - name: Glomma\n    length: 621',
  http: 'GET /rivers HTTP/1.1\nHost: example.com\n\nDELETE /rivers/1 HTTP/1.1',
  diff: '- a dry river\n+ a wet river',
  md: '# River\n\nSome **bold** text.',
};
const block = ([name, text]) => [p(name), code(name, text)];

export const scenes = [
  {
    name: 'colors of several languages',
    stored: {
      documents: library({
        content: Object.entries(samples).slice(0, 5).flatMap(block),
      }),
    },
  },
  {
    name: 'colors of more languages',
    stored: {
      documents: library({
        content: Object.entries(samples).slice(5, 10).flatMap(block),
      }),
    },
  },
  {
    name: 'colors of the remaining languages',
    stored: {
      documents: library({
        content: Object.entries(samples).slice(10).flatMap(block),
      }),
    },
  },
  {
    name: 'colors in the dark',
    theme: 'dark',
    stored: {
      documents: library({
        content: ['ts', 'css', 'http'].flatMap((name) =>
          block([name, samples[name]])
        ),
      }),
    },
  },
  {
    name: 'languages without colors',
    stored: {
      documents: library({
        content: [
          code('', 'no language'),
          code('text', 'const plain = "text";'),
          code('river', 'const unknown = "language";'),
          code('js title="river.js" {1}', 'const named = "file";'),
          code('{ .js }', 'const odd = "name";'),
        ],
      }),
    },
  },
  {
    name: 'code is written',
    stored: {
      documents: library({ content: [code('js', 'let river;'), p('Text')] }),
    },
    async play({ clickText, press, type, capture }) {
      await clickText('river');
      await press('Mod+ArrowRight');
      await type(' // wide', { time: 0 });
      await capture('the colors come a moment later');
      await type('!');
      await capture('a second later');
      await press('Enter');
      await type('return "a river');
      await capture('a text without an end');
      await press('Mod+z');
      await capture('undone');
    },
  },
  {
    name: 'code is pasted',
    stored: { documents: library({ content: [p('Text')] }) },
    async play({ clickText, paste, capture }) {
      await clickText('Text', { side: 'end' });
      await paste('```python\nriver = 621\n```', { time: 0 });
      await capture('right away');
      await paste('');
      await capture('a second later');
    },
  },
  {
    name: 'code in lists and quotes',
    stored: {
      documents: library({
        content: [
          bullets([p('An item'), code('js', 'let river = 1;')]),
          quote(p('A quote'), code('css', 'p { color: red }')),
        ],
      }),
    },
  },
  {
    name: 'much code',
    stored: {
      documents: library({
        content: [
          h(2, 'Code'),
          code('js', 'const river = [1, "two", null];\n'.repeat(1200)),
          code('js', 'const last = "has colors?";'),
        ],
      }),
    },
  },
];
