import { library } from '../documents.mjs';

export const covers = [
  'src/editor/markdown.ts',
  'src/editor/serializeMarkdown.ts',
  'src/editor/schema.ts',
  'src/library/markdown.ts',
  'src/library/documents.ts',
  'src/editor/page.css',
];

/** Opens a file, and saves it again in both forms. */
const file = (name, text, { size = [1280, 1000], type = 'md' } = {}) => ({
  name,
  size,
  stored: { documents: library({ title: 'Empty' }) },
  async play({ bring, click, capture }) {
    const menu = (title) => click('button', title, { in: ['banner'] });
    bring({ name: `river.${type}`, text });
    await menu(/^Empty/);
    await click('button', 'Import document');
    await capture('opened');
    await menu(/^river/);
    await click('button', 'Download Markdown');
    await menu(/^river/);
    await click('button', 'Download MDX');
    await capture('saved again');
  },
});

export const scenes = [
  file(
    'headings',
    `# One

## Two

### Three

#### Four

##### Five

###### Six

Under a line
============

Under a thin line
-----------------

# With **bold**, *italic* and \`code\` #

#Not a heading
`
  ),
  file(
    'marks',
    `**bold**, *italic*, ***both***, ~~gone~~, \`code\`, __bold__ and _italic_.

**bold with *italic* in it** and *italic with \`code\` in it*.

snake_case_words, 2 * 3 * 4, ~one~ and \`\`code with a \` tick\`\`.

\\*escaped\\*, &copy; &amp; &#35; and a \\
line that breaks.
Two spaces  
break as well.
`
  ),
  file(
    'links',
    `[a link](https://example.com "with a title"), <https://example.com/auto>,
https://example.com/bare, www.example.com and river@example.com.

[a reference][river], [river] and [nothing][none].

[to a file](./other.md), [to a heading](#river), [mail](mailto:river@example.com)
and [a script](javascript:alert(1)).

[**bold** in a link](https://example.com/a(b)c)

[river]: https://example.com/river 'A river'
`
  ),
  file(
    'lists',
    `- One
- Two
  - Deeper
    - Still deeper
- Three

  With a second paragraph.

5. Five
6. Six
   1. Within

* Stars

+ Plus

- [ ] To do
- [x] Done

-

1. One

   \`\`\`js
   let inAList;
   \`\`\`
2. Two

   > A quote
`
  ),
  file(
    'quotes',
    `> One line
> and another one.
>
> > Within.
>
> - A list

> [!NOTE]
> Something to know.

> [!WARNING] Not only a label
> Text.
`
  ),
  file(
    'code',
    `\`\`\`js title="river.js" {1,3}
const river = { high: true };
\`\`\`

~~~
without a language
~~~

    with four spaces

\`\`\`\`md
\`\`\`js
within
\`\`\`
\`\`\`\`

\`\`\`unknown
what is this
\`\`\`

\`\`\`
`
  ),
  file(
    'tables',
    `| River | Height |
| :---- | -----: |
| Seine | 3 m    |
| Loire | **4 m** |

| One |
| --- |

Text | with | bars
`
  ),
  file(
    'images',
    `![A river](https://example.com/river.png)

![A river](./river.png "High") within a line.

![][river]

[![A badge](https://example.com/badge.svg)](https://example.com)

![A dot](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==)

[river]: https://example.com/other.png
`
  ),
  file(
    'HTML',
    `<div align="center">
  <img src="river.png" alt="A river">
  <br>
</div>

Text with <b>bold</b>, <br> and <kbd>Esc</kbd>.

<!-- A comment -->

<details>
<summary>More</summary>

Text within.

</details>

<script>alert(1)</script>
`
  ),
  file(
    'notes, rules and the front of a file',
    `---
title: Rivers
tags: [high, low]
---

A note[^1] and another one[^river].

---

***

[^1]: The first.
[^river]: The second,
    on two lines.

$x^2$ and

$$
y = x
$$
`
  ),
  file('the front of a file in TOML', '+++\ntitle = "Rivers"\n+++\n\nText.\n'),
  file(
    'line ends of Windows',
    '# Rivers\r\n\r\nOne\r\ntwo\r\n\r\n- a\r\n- b\r\n'
  ),
  file(
    'signs that mean something',
    `1\\. Not a list

\\- Not a list

\\# Not a heading

&lt;tag&gt; and \\<tag>

\\[not a link\\](x) and a | bar

+ 1

{braces} and import this
`
  ),
  file(
    'MDX with everything',
    `import { Chart } from './chart';
export const meta = { title: 'Rivers' };

# {meta.title}

<Chart data={[1, 2, 3]} onClick={() => a > b} {...props} />

{/* A comment */}

Text with {1 + 1} and <Badge color="red">a **bold** badge</Badge>.

<Note>
  Two spaces

  - in a list
    - and deeper

  \`\`\`js
  let river;
  \`\`\`
</Note>

<>
A fragment.
</>

<div className="river">
  <p>HTML in MDX</p>
</div>

> <Note>In a quote</Note>

- <Note>In a list</Note>

<Ui.Card.Title>With dots</Ui.Card.Title>

<A><B>In each other</B></A>
`,
    { type: 'mdx', size: [1280, 1600] }
  ),
  file(
    'MDX that is written closely',
    `<Tabs>
<Tab value="a">One</Tab>
<Tab value="b">Two</Tab>
</Tabs>
<Note>Short</Note>
<Note
  title="On several lines"
  wide
>
Text.
</Note>

<Empty/><Empty />

<Note></Note>
`,
    { type: 'mdx' }
  ),
  file(
    'components in Markdown',
    `<Note title="Mind">

The gap.

</Note>

Text with { braces }.
`
  ),
];
