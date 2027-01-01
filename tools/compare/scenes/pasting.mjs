import {
  bullets,
  code,
  h,
  image,
  library,
  link,
  marked,
  mdx,
  numbers,
  p,
  quote,
  rule,
  title,
} from '../documents.mjs';

export const covers = [
  'editor/clipboard.ts',
  'editor/markdown.ts',
  'editor/schema.ts',
  'editor/autolink.ts',
  'workspace/Workspace.tsx',
];

const text = () =>
  library({
    title: 'Rivers',
    content: [
      p('The river runs past the old mill.'),
      p('Nobody has lived there for years.'),
    ],
  });
const end = ['years.', { side: 'end' }];

const MARKDOWN = `# The mill

Some *slanted*, **bold** and ~~old~~ text with \`code\` and a [link](https://example.com).

- One
- Two
  1. Deep
- [x] Done

> Quoted

\`\`\`js
let river = 1;
\`\`\`

| A | B |
| - | - |
| 1 | 2 |
`;

/** What a document of Google Docs puts on the clipboard, shortened. */
const GOOGLE = `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><h2 dir="ltr" style="line-height:1.38;margin-top:18pt;"><span style="font-size:16pt;font-family:Arial;font-weight:400;">Rivers of the north</span></h2><p dir="ltr"><span style="font-size:11pt;font-family:Arial;font-weight:400;">The </span><span style="font-size:11pt;font-weight:700;">Glomma</span><span style="font-size:11pt;font-style:italic;"> is long.</span></p><div dir="ltr" align="left"><table style="border:none;border-collapse:collapse;"><colgroup><col width="301" /><col width="301" /></colgroup><tbody><tr style="height:0pt"><td style="border:solid #000 1pt;"><p dir="ltr"><span style="font-size:11pt;">River</span></p></td><td><p dir="ltr"><span style="font-size:11pt;">Length</span></p></td></tr><tr><td><p dir="ltr"><span style="font-size:11pt;">Glomma</span></p></td><td><p dir="ltr"><span style="font-size:11pt;">621 km</span></p></td></tr></tbody></table></div><ul style="margin-top:0;"><li dir="ltr" style="list-style-type:disc;font-size:11pt;" aria-level="1"><p dir="ltr" role="presentation"><span style="font-size:11pt;">Salmon</span></p></li><li dir="ltr" aria-level="1"><p dir="ltr"><span style="text-decoration:underline;">Trout</span></p></li></ul></b><br class="Apple-interchange-newline">`;

/** What a website puts on the clipboard. */
const WEBSITE = `<html><body><!--StartFragment--><h1>Rivers</h1><p>A <a href="/wiki/River" title="River">river</a> is a <strong>natural</strong> <em>stream</em>.<br>It flows<sup>1</sup> <mark>downhill</mark>.</p><div>A box<div>in a box</div></div><ol start="3"><li>Three</li><li>Four<ul><li>Deep</li></ul></li></ol><blockquote><p>Quoted</p></blockquote><hr><pre>two
  lines</pre><dl><dt>Term</dt><dd>Meaning</dd></dl><script>alert(1)</script><a href="javascript:alert(1)">bad</a> <a href="https://example.com/a">good</a><!--EndFragment--></body></html>`;

export const scenes = [
  {
    name: 'several lines of text',
    stored: { documents: text() },
    async play({ clickText, paste, press, capture }) {
      await clickText(...end);
      await paste(
        'One line\nand another\n\nA new paragraph\n\n\nAnd a last one'
      );
      await capture('pasted');
      await press('Mod+z');
      await capture('undone');
    },
  },
  {
    name: 'a word over a selection',
    stored: { documents: text() },
    async play({ select, paste, capture }) {
      await select('old mill');
      await paste('new bridge');
      await capture();
    },
  },
  {
    name: 'Markdown as text',
    stored: { documents: text() },
    async play({ clickText, paste, press, capture }) {
      await clickText(...end);
      await paste(MARKDOWN);
      await capture('becomes what it means');
      await press('Mod+z');
      await capture('undone');
    },
  },
  {
    name: 'Markdown in an empty document',
    stored: { documents: library({}) },
    async play({ paste, capture }) {
      await paste(MARKDOWN);
      await capture();
    },
  },
  {
    name: 'Markdown without formatting',
    stored: { documents: text() },
    async play({ clickText, paste, capture }) {
      await clickText(...end);
      await paste(MARKDOWN, { plain: true });
      await capture();
    },
  },
  {
    name: 'Markdown within a line',
    stored: { documents: text() },
    async play({ clickText, paste, capture }) {
      await clickText('old', { side: 'start' });
      await paste('**very** ');
      await capture('a word');
      await paste('## A heading');
      await capture('a heading splits the line');
    },
  },
  {
    name: 'text that only looks like Markdown',
    stored: { documents: text() },
    async play({ clickText, paste, capture }) {
      await clickText(...end);
      await paste(' 2 * 3 = 6, a_b_c, 5 < 6, #1 and [x]. ');
      await capture();
    },
  },
  {
    name: 'MDX as text',
    stored: { documents: text() },
    async play({ clickText, paste, capture }) {
      await clickText(...end);
      await paste(
        'import { River } from "./river"\n\n<Callout type="tip">\n  Mind the **gap**.\n</Callout>\n\nPress <Kbd>Esc</Kbd> at {river.height}.'
      );
      await capture('whole');
      await paste('<Callout type="tip">\n  Never closed');
      await capture('broken');
    },
  },
  {
    name: 'data of its own kind',
    stored: { documents: text() },
    async play({ clickText, paste, capture }) {
      await clickText(...end);
      await paste({
        'text/markdown': '*Markdown*',
        text: 'text',
        html: '<b>HTML</b>',
      });
      await capture('Markdown');
      await paste({ 'text/mdx': '<Kbd>MDX</Kbd>', text: 'text' });
      await capture('MDX');
      await paste({ 'text/mdx': '<Kbd>Broken', text: 'text instead' });
      await capture('broken MDX');
    },
  },
  {
    name: 'from Google Docs',
    stored: { documents: text() },
    async play({ clickText, paste, press, capture }) {
      await clickText(...end);
      await press('Enter');
      await paste({
        html: GOOGLE,
        text: 'Rivers of the north\nThe Glomma is long.\nRiver\tLength\nGlomma\t621 km\n* Salmon\n* Trout',
      });
      await capture();
    },
  },
  {
    name: 'from a website',
    stored: { documents: text() },
    async play({ clickText, paste, press, capture }) {
      await clickText(...end);
      await press('Enter');
      await paste({ html: WEBSITE, text: 'Rivers\n\nA river is…' });
      await capture();
    },
  },
  {
    name: 'from a website without formatting',
    stored: { documents: text() },
    async play({ clickText, paste, capture }) {
      await clickText(...end);
      await paste(
        { html: WEBSITE, text: 'Rivers\n\nA river is a stream.' },
        { plain: true }
      );
      await capture();
    },
  },
  {
    name: 'from a code editor',
    stored: { documents: text() },
    async play({ clickText, paste, capture }) {
      await clickText(...end);
      await paste({
        html: '<meta charset="utf-8"><div style="color:#d4d4d4;font-family:Menlo;white-space:pre;"><div><span style="color:#569cd6;"># Title</span></div><br><div>Some <span>**bold**</span> text</div></div>',
        text: '# Title\n\nSome **bold** text',
      });
      await capture('reads it as Markdown');
    },
  },
  {
    name: 'an address at the caret',
    sites: { 'https://example.com/river': { down: true } },
    stored: { documents: text() },
    async play({ clickText, paste, capture }) {
      await clickText(...end);
      await paste(' example.com/mill ');
      await capture('without https');
      await paste('someone@example.com');
      await capture('of a person');
      await paste('https://example.com/river');
      await capture('a website that does not answer');
    },
  },
  {
    name: 'an address over a selection',
    stored: { documents: text() },
    async play({ select, paste, press, capture }) {
      await select('old mill');
      await paste('https://example.com/mill');
      await capture('becomes its link');
      await press('Mod+z');
      await capture('undone');
    },
  },
  {
    name: 'an address in code',
    stored: {
      documents: library({
        content: [
          p('Write ', marked('curl', 'code'), ' here.'),
          code('sh', 'curl '),
        ],
      }),
    },
    async play({ clickText, press, paste, capture }) {
      await clickText('curl');
      await paste('https://example.com/a');
      await capture('stays text within a line');
      await press('Mod+ArrowDown');
      await paste('https://example.com/b');
      await capture('and in a block');
    },
  },
  {
    name: 'a list of addresses',
    stored: { documents: text() },
    async play({ clickText, paste, capture }) {
      await clickText(...end);
      await paste({
        'text/uri-list':
          '# Rivers\r\nhttps://example.com/a\r\nhttps://example.com/b',
      });
      await capture();
    },
  },
  {
    name: 'into a title',
    stored: {
      documents: library({ content: [title('Rivers'), p('Text.')] }),
    },
    async play({ clickText, paste, capture }) {
      await clickText('Rivers', { side: 'end' });
      await paste({ html: '<p> and <b>lakes</b></p>', text: ' and lakes' });
      await capture('a paragraph');
      await paste({ html: '<p>One</p><p>Two</p>', text: 'One\nTwo' });
      await capture('two paragraphs');
      await paste({ html: '<ul><li>Item</li></ul>', text: 'Item' });
      await capture('a list');
    },
  },
  {
    name: 'into a code block',
    stored: { documents: library({ content: [code('js', 'let a'), p('.')] }) },
    async play({ clickText, press, paste, capture }) {
      await clickText('let a');
      await press('Mod+ArrowRight');
      await paste({
        html: '<p><b>bold</b></p><p>second</p>',
        text: ' = 1;\n**not bold**',
      });
      await capture();
    },
  },
  {
    name: 'over the whole document',
    stored: { documents: text() },
    async play({ clickText, press, paste, capture }) {
      await clickText('river');
      await press('Mod+a');
      await paste('New text.');
      await capture('text');
      await press('Mod+a');
      await paste('# New title\n\nWith *text*.');
      await capture('Markdown');
    },
  },
  {
    name: 'what is copied',
    stored: {
      documents: library({
        content: [
          h(2, 'A heading'),
          p(
            'With ',
            marked('bold', 'strong'),
            ', ',
            link('a link', 'https://example.com'),
            ' and ',
            marked('code', 'code'),
            '.'
          ),
          bullets('One', ['Two', numbers('Deep')]),
          quote(p('Quoted')),
          rule,
          code('js', 'let river;\nlet lake;'),
          image('/landscape.svg', 'Mountains'),
        ],
      }),
    },
    async play({ select, clickText, press, capture }) {
      await select('With', 'a link');
      await press('Mod+c');
      await capture('part of a line');
      await select('A heading', 'One');
      await press('Mod+c');
      await capture('several blocks');
      await select('river', 'lake');
      await press('Mod+c');
      await capture('code');
      await clickText('Quoted');
      await press('Mod+a');
      await press('Mod+c');
      await capture('everything');
      await press('Mod+x');
      await capture('cut');
      await press('Mod+v');
      await capture('and pasted again');
    },
  },
  {
    name: 'components are copied and pasted',
    stored: {
      documents: library(
        {
          title: 'guide.mdx',
          importFormat: 'mdx',
          content: mdx(
            p('Before.'),
            {
              type: 'mdx_component',
              attrs: {
                name: 'Callout',
                open: '<Callout type="tip">',
                close: '</Callout>',
                compact: false,
                indented: true,
              },
              content: [p('Mind the gap.')],
            },
            p('After.')
          ),
        },
        { title: 'Other', content: [p('Text.')] }
      ),
    },
    async play({ clickText, press, click, capture }) {
      await clickText('Before.');
      await press('Mod+a');
      await press('Mod+c');
      await capture('copied');
      await click('button', 'Other · GT Page document');
      await clickText('Text.', { side: 'end' });
      await press('Mod+v');
      await capture('pasted in a document without components');
    },
  },
  {
    name: 'a lone paragraph stays within the line',
    stored: {
      documents: library(
        { content: [p('word')] },
        { content: [p('One two.')] }
      ),
    },
    async play({ clickText, click, press, capture }) {
      await clickText('word');
      await press('Mod+a');
      await press('Mod+c');
      await click('button', 'One two. · GT Page document');
      await clickText('One ', { side: 'end' });
      await press('Mod+v');
      await capture();
    },
  },
  {
    name: 'nobody has clicked into the text before',
    stored: {
      documents: library({ content: [p('Bread, milk and two lemons.')] }),
    },
    async play({ click, paste, type, capture }) {
      await click('button', 'Numbered list');
      await paste({
        html: '<p>A <b>bold</b> <a href="https://example.com">link</a></p>',
        text: 'A bold link',
      });
      await capture('the caret is behind what was pasted');
      await type(' and');
      await capture('and what comes next is there');
    },
  },
  {
    name: 'a long text',
    stored: { documents: text() },
    async play({ clickText, paste, capture }) {
      await clickText(...end);
      await paste(
        Array.from(
          { length: 200 },
          (_, i) => `Paragraph ${i + 1} of a rather long text about rivers.`
        ).join('\n\n')
      );
      await capture();
    },
  },
];
