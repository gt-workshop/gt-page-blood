// What programs put on the clipboard as HTML, each in its own style, with random content.

const WORDS = [
  'Hills',
  'and',
  'valleys',
  'a',
  'river',
  'in June',
  '12.5',
  '\u2019tis',
  'caf\u00e9',
  '\u{1f33f}',
  'x < y',
  'salt & pepper',
  '"so"',
  '-',
  '# no',
  '*a*',
  '1.',
];
const escaped = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const quoted = (text) => escaped(text).replace(/"/g, '&quot;');
const LINKS = [
  'https://example.org/',
  'https://example.org/a?b=1&c=2',
  'mailto:someone@example.org',
  '#part',
];

// What is written: blocks with runs of text, which have marks.

function randomRun(c) {
  const run = {
    text:
      c.some(() => c.pick(WORDS), 1, 0.6).join(' ') +
      c.pick(['', '', ' ', '  ']),
  };
  for (const mark of ['bold', 'italic', 'underline', 'strike', 'code'])
    run[mark] = c.is(0.15);
  if (c.is(0.15)) run.link = c.pick(LINKS);
  if (c.is(0.1)) run.size = c.pick([8, 14, 18.5, 24]);
  return run;
}
const randomRuns = (c) => c.some(() => randomRun(c), c.is(0.9) ? 1 : 0, 0.5);
function randomList(c, depth) {
  const items = c.some(
    () => ({
      runs: randomRuns(c),
      list: depth < 2 && c.is(0.25) ? randomList(c, depth + 1) : undefined,
    }),
    1,
    0.6
  );
  return { kind: 'list', isOrdered: c.is(0.4), items };
}
function randomBlock(c) {
  const way = c.next();
  if (way < 0.5) return { kind: 'paragraph', runs: randomRuns(c) };
  if (way < 0.62)
    return { kind: 'heading', level: 1 + c.below(4), runs: randomRuns(c) };
  if (way < 0.78) return randomList(c, 0);
  if (way < 0.88) return randomTable(c);
  if (way < 0.94)
    return {
      kind: 'code',
      lines: c.some(
        () => c.pick(['let a = 1', '  if (a < 2) {', '', '}', '\treturn "x"']),
        1,
        0.7
      ),
    };
  return c.is(0.5) ? { kind: 'rule' } : { kind: 'image' };
}
function randomTable(c) {
  const width = 1 + c.below(3);
  return {
    kind: 'table',
    rows: c.some(
      () => Array.from({ length: width }, () => randomRuns(c)),
      1,
      0.6
    ),
  };
}
const randomBlocks = (c) => c.some(() => randomBlock(c), 1, 0.65);

// The programs.

function googleDocs(c, blocks) {
  const style = (run) =>
    `font-size:${run.size ?? 11}pt;font-family:Arial,sans-serif;color:${run.link ? '#1155cc' : '#000000'};background-color:transparent;font-weight:${run.bold ? 700 : 400};` +
    `font-style:${run.italic ? 'italic' : 'normal'};font-variant:normal;text-decoration:${run.underline || run.link ? 'underline' : run.strike ? 'line-through' : 'none'};vertical-align:baseline;white-space:pre;white-space:pre-wrap;`;
  const span = (run) =>
    `<span style="${style(run)}">${escaped(run.text)}</span>`;
  const runs = (list) =>
    list
      .map((run) =>
        run.link
          ? `<a href="${quoted(run.link)}" style="text-decoration:none;">${span(run)}</a>`
          : span(run)
      )
      .join('');
  const line =
    'dir="ltr" style="line-height:1.38;margin-top:0pt;margin-bottom:0pt;"';
  const list = ({ isOrdered, items }, level = 1) => {
    const tag = isOrdered ? 'ol' : 'ul';
    const inside = items.map(
      (item) =>
        `<li dir="ltr" style="list-style-type:${isOrdered ? 'decimal' : 'disc'};${style({})}" aria-level="${level}"><p ${line} role="presentation">${runs(item.runs)}</p></li>${item.list ? list(item.list, level + 1) : ''}`
    );
    return `<${tag} style="margin-top:0;margin-bottom:0;padding-inline-start:48px;">${inside.join('')}</${tag}>`;
  };
  const block = (b) => {
    if (b.kind === 'heading')
      return `<h${b.level} dir="ltr" style="line-height:1.38;margin-top:20pt;margin-bottom:6pt;">${runs(b.runs)}</h${b.level}>`;
    if (b.kind === 'list') return list(b);
    if (b.kind === 'rule') return '<p><hr /></p>';
    if (b.kind === 'image')
      return `<p ${line}><span style="${style({})}"><span style="border:none;display:inline-block;overflow:hidden;width:60px;height:40px;"><img src="https://example.org/a.png" width="60" height="40" style="margin-left:0px;margin-top:0px;" /></span></span></p>`;
    if (b.kind === 'code')
      return b.lines
        .map((text) => `<p ${line}>${text ? span({ text }) : ''}</p>`)
        .join('');
    if (b.kind !== 'table')
      return b.runs.length ? `<p ${line}>${runs(b.runs)}</p>` : '<br />';
    const rows = b.rows.map(
      (row) =>
        `<tr style="height:0pt">${row.map((cell) => `<td style="border-left:solid #000000 1pt;border-right:solid #000000 1pt;vertical-align:top;padding:5pt 5pt 5pt 5pt;overflow:hidden;">${cell.length ? `<p ${line}>${runs(cell)}</p>` : '<br />'}</td>`).join('')}</tr>`
    );
    return `<div dir="ltr" style="margin-left:0pt;" align="left"><table style="border:none;border-collapse:collapse;table-layout:fixed;width:468pt"><colgroup>${'<col />'.repeat(b.rows[0].length)}</colgroup><tbody>${rows.join('')}</tbody></table></div>`;
  };
  return `<meta charset='utf-8'><meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1f2e3d4c-7fff-0000-1111-222233334444">${blocks.map(block).join('')}</b>${c.pick(['', '<br class="Apple-interchange-newline">'])}`;
}

const OFFICE = (program) => `<html xmlns:v="urn:schemas-microsoft-com:vml"
xmlns:o="urn:schemas-microsoft-com:office:office"
xmlns:${program === 'Word' ? 'w="urn:schemas-microsoft-com:office:word"\nxmlns:m="http://schemas.microsoft.com/office/2004/12/omml"' : 'x="urn:schemas-microsoft-com:office:excel"'}
xmlns="http://www.w3.org/TR/REC-html40">

<head>
<meta http-equiv=Content-Type content="text/html; charset=utf-8">
<meta name=ProgId content=${program === 'Word' ? 'Word.Document' : 'Excel.Sheet'}>
<meta name=Generator content="Microsoft ${program} 15">
<link rel=File-List
href="file:///C:/Temp/msohtmlclip1/01/clip_filelist.xml">
`;
function word(c, blocks) {
  const marked = (run) => {
    // Lines are broken anywhere between words.
    let html = escaped(run.text)
      .replace(/ {2}$/, '&nbsp; ')
      .replace(/ (?=\S)/g, () => (c.is(0.1) ? '\n' : ' '));
    if (run.size)
      html = `<span style='font-size:${run.size.toFixed(1)}pt;mso-bidi-font-size:12.0pt'>${html}</span>`;
    if (run.code)
      html = `<span style='font-family:"Courier New"'>${html}</span>`;
    if (run.strike) html = `<s>${html}</s>`;
    if (run.underline) html = `<u>${html}</u>`;
    if (run.italic) html = `<i style='mso-bidi-font-style:normal'>${html}</i>`;
    if (run.bold) html = `<b style='mso-bidi-font-weight:normal'>${html}</b>`;
    return run.link ? `<a\nhref="${quoted(run.link)}">${html}</a>` : html;
  };
  const runs = (list) =>
    `${list.length ? list.map(marked).join('') : '<o:p>&nbsp;</o:p>'}<o:p></o:p>`;
  const item = ({ runs: list, list: inner }, isOrdered, level, i, count) => {
    const place =
      count === 1
        ? ''
        : i === 0
          ? 'CxSpFirst'
          : i === count - 1
            ? 'CxSpLast'
            : 'CxSpMiddle';
    const sign = isOrdered ? `${i + 1}.` : level === 1 ? '\u00b7' : 'o';
    const font = isOrdered
      ? ''
      : `;font-family:Symbol;mso-fareast-font-family:Symbol;mso-bidi-font-family:\nSymbol`;
    return `<p class=MsoListParagraph${place} style='${level > 1 ? `margin-left:${level / 2}in;mso-add-space:auto;` : ''}text-indent:-.25in;mso-list:l0 level${level} lfo1'><![if !supportLists]><span\nstyle='mso-bidi-font-family:"Times New Roman"${font}'><span\nstyle='mso-list:Ignore'>${sign}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;\n</span></span></span><![endif]>${runs(list)}</p>\n\n${inner ? items(inner, level + 1) : ''}`;
  };
  const items = ({ isOrdered, items: list }, level = 1) =>
    list.map((one, i) => item(one, isOrdered, level, i, list.length)).join('');
  const block = (b) => {
    if (b.kind === 'heading')
      return `<h${b.level}>${runs(b.runs)}</h${b.level}>\n\n`;
    if (b.kind === 'list') return items(b);
    if (b.kind === 'code')
      return b.lines
        .map(
          (text) =>
            `<p class=MsoNormal>${runs(text ? [{ text, code: true }] : [])}</p>\n\n`
        )
        .join('');
    if (b.kind === 'rule')
      return `<div class=MsoNormal align=center style='text-align:center'>\n\n<hr size=2 width="100%" align=center>\n\n</div>\n\n`;
    if (b.kind === 'image')
      return `<p class=MsoNormal><!--[if gte vml 1]><v:shape id="Picture_x0020_1" o:spid="_x0000_i1025" type="#_x0000_t75"\n style='width:60pt;height:40pt'>\n <v:imagedata src="file:///C:/Temp/msohtmlclip1/01/clip_image001.png"/>\n</v:shape><![endif]--><![if !vml]><img width=80 height=53\nsrc="file:///C:/Temp/msohtmlclip1/01/clip_image001.png" v:shapes="Picture_x0020_1"><![endif]><o:p></o:p></p>\n\n`;
    if (b.kind !== 'table') return `<p class=MsoNormal>${runs(b.runs)}</p>\n\n`;
    const rows = b.rows.map(
      (row, i) =>
        ` <tr style='mso-yfti-irow:${i}${i === 0 ? ';mso-yfti-firstrow:yes' : ''}'>\n${row.map((cell) => `  <td width=${312} valign=top style='width:233.75pt;border:solid windowtext 1.0pt;\n  mso-border-alt:solid windowtext .5pt;padding:0in 5.4pt 0in 5.4pt'>\n  <p class=MsoNormal>${runs(cell)}</p>\n  </td>\n`).join('')} </tr>\n`
    );
    return `<table class=MsoTableGrid border=1 cellspacing=0 cellpadding=0\n style='border-collapse:collapse;border:none;mso-yfti-tbllook:1184'>\n${rows.join('')}</table>\n\n`;
  };
  const head = `<!--[if gte mso 9]><xml>
 <o:OfficeDocumentSettings>
  <o:AllowPNG/>
 </o:OfficeDocumentSettings>
</xml><![endif]-->
<!--[if gte mso 9]><xml>
 <w:WordDocument>
  <w:View>Normal</w:View>
  <w:TrackMoves>false</w:TrackMoves>
  <w:DoNotPromoteQF/>
 </w:WordDocument>
</xml><![endif]-->
<style>
<!--
 /* Font Definitions */
 @font-face
\t{font-family:"Cambria Math";
\tpanose-1:2 4 5 3 5 4 6 3 2 4;
\tmso-font-charset:0;}
 /* Style Definitions */
 p.MsoNormal, li.MsoNormal, div.MsoNormal
\t{mso-style-unhide:no;
\tmso-style-qformat:yes;
\tmargin:0in;
\tfont-size:12.0pt;
\tfont-family:"Aptos",sans-serif;}
h1
\t{mso-style-priority:9;
\tmso-style-next:Normal;
\tfont-size:20.0pt;
\tfont-weight:normal;}
a:link, span.MsoHyperlink
\t{color:#467886;
\ttext-decoration:underline;
\ttext-underline:single;}
@page WordSection1
\t{size:8.5in 11.0in;
\tmargin:1.0in 1.0in 1.0in 1.0in;}
div.WordSection1
\t{page:WordSection1;}
 /* List Definitions */
 @list l0
\t{mso-list-id:1;
\tmso-list-type:hybrid;}
@list l0:level1
\t{mso-level-number-format:bullet;
\tmso-level-text:\uf0b7;
\tfont-family:Symbol;}
-->
</style>
<!--[if gte mso 10]>
<style>
 /* Style Definitions */
 table.MsoNormalTable
\t{mso-style-name:"Table Normal";
\tfont-size:12.0pt;}
</style>
<![endif]-->
</head>
`;
  return `${OFFICE('Word')}${head}\n<body lang=EN-US style='tab-interval:.5in;word-wrap:break-word'>\n<!--StartFragment-->\n\n${blocks.map(block).join('')}<!--EndFragment-->\n</body>\n\n</html>\n${c.pick(['', '\0'])}`;
}

function excel(c) {
  const { rows } = randomTable(c);
  const cell = (runs) => {
    const text = runs
      .map((run) => escaped(run.text))
      .join('')
      .trim();
    if (!text) return `  <td></td>\n`;
    const isNumber = /^[\d.]+$/.test(text);
    return `  <td ${c.is(0.3) ? 'colspan=1 ' : ''}height=21 class=xl6${c.below(9)} ${isNumber ? 'align=right ' : ''}width=87 style='height:16.0pt;width:65pt'>${runs[0].bold ? `<font class="font5">${text}</font>` : text}</td>\n`;
  };
  return `${OFFICE('Excel')}<style>
<!--table
\t{mso-displayed-decimal-separator:"\\.";
\tmso-displayed-thousand-separator:"\\,";}
@page
\t{margin:.75in .7in .75in .7in;}
tr
\t{mso-height-source:auto;}
col
\t{mso-width-source:auto;}
td
\t{padding-top:1px;
\tcolor:black;
\tfont-size:12.0pt;
\tfont-weight:400;
\ttext-decoration:none;
\twhite-space:nowrap;}
.xl65
\t{font-weight:700;
\tmso-number-format:"\\@";}
-->
</style>
</head>

<body link="#467886" vlink="#96607D">

<table border=0 cellpadding=0 cellspacing=0 width=174 style='border-collapse:
 collapse;width:130pt'>
${c.is(0.5) ? '<!--StartFragment-->\n' : ''} <col width=87 span=${rows[0].length} style='width:65pt'>
${rows.map((row) => ` <tr height=21 style='height:16.0pt'>\n${row.map(cell).join('')} </tr>\n`).join('')}<!--EndFragment-->
</table>

</body>

</html>
`;
}

/** What text programs of a Mac write, such as Pages, Notes and TextEdit. */
function pages(c, blocks) {
  const styles = new Map();
  const classOf = (kind, css) => {
    const all = styles.get(kind) ?? [];
    styles.set(kind, all);
    if (!all.includes(css)) all.push(css);
    return `class="${kind === 'span' ? 's' : kind === 'table' ? 't' : kind}${all.indexOf(css) + 1}"`;
  };
  const marked = (run) => {
    const css = [
      run.size
        ? `font: ${run.size.toFixed(1)}px 'Helvetica Neue'`
        : "font: 11.0px 'Helvetica Neue'",
    ];
    if (run.underline || run.link) css.push('text-decoration: underline');
    if (run.strike) css.push('text-decoration: line-through');
    let html = escaped(run.text).replace(
      / {2,}/g,
      (spaces) =>
        `<span class="Apple-converted-space">${'\u00a0'.repeat(spaces.length)}</span>`
    );
    if (run.italic) html = `<i>${html}</i>`;
    if (run.bold) html = `<b>${html}</b>`;
    if (run.link) html = `<a href="${quoted(run.link)}">${html}</a>`;
    return css.length > 1 || run.size
      ? `<span ${classOf('span', css.join('; '))}>${html}</span>`
      : html;
  };
  const runs = (list) => list.map(marked).join('') || '<br>';
  const line = (list, css = '') =>
    `<p ${classOf('p', `margin: 0.0px 0.0px 0.0px 0.0px; font: 11.0px 'Helvetica Neue'; color: #000000${css}`)}>${runs(list)}</p>\n`;
  const list = ({ isOrdered, items }) => {
    const tag = isOrdered ? 'ol' : 'ul';
    return `<${tag} class="${tag}1">\n${items.map((item) => `<li ${classOf('li', "margin: 0.0px 0.0px 0.0px 0.0px; font: 11.0px 'Helvetica Neue'")}>${c.is(0.5) ? '<span class="s1"></span>' : ''}${runs(item.runs)}</li>\n${item.list ? list(item.list) : ''}`).join('')}</${tag}>\n`;
  };
  const block = (b) => {
    if (b.kind === 'list') return list(b);
    if (b.kind === 'heading')
      return `<h${b.level} ${classOf('p', `margin: 0.0px 0.0px 12.0px 0.0px; font: ${26 - b.level * 2}.0px 'Helvetica Neue'`)}>${runs(b.runs)}</h${b.level}>\n`;
    if (b.kind === 'code')
      return b.lines
        .map(
          (text) =>
            `<p class="p1">${escaped(text).replace(/\t/g, '<span class="Apple-tab-span">\t</span>') || '<br>'}</p>\n`
        )
        .join('');
    if (b.kind === 'rule') return line([]);
    if (b.kind === 'image') return line([{ text: '\ufffc' }]);
    if (b.kind !== 'table') return line(b.runs);
    return `<table cellspacing="0" cellpadding="0" ${classOf('table', 'border-collapse: collapse')}>\n<tbody>\n${b.rows.map((row) => `<tr>\n${row.map((cell) => `<td valign="top" ${classOf('td', 'border-style: solid; border-width: 1.0px; padding: 4.0px')}>\n${line(cell)}</td>\n`).join('')}</tr>\n`).join('')}</tbody>\n</table>\n`;
  };
  const body = blocks.map(block).join('');
  const sheet = [...styles].flatMap(([kind, all]) =>
    all.map(
      (css, i) =>
        `${kind}.${kind === 'span' ? 's' : kind === 'table' ? 't' : kind}${i + 1} {${css}}`
    )
  );
  return `<!DOCTYPE html PUBLIC "-//W3C//DTD HTML 4.01//EN" "http://www.w3.org/TR/html4/strict.dtd">
<html>
<head>
<meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
<meta http-equiv="Content-Style-Type" content="text/css">
<title></title>
<meta name="Generator" content="Cocoa HTML Writer">
<meta name="CocoaVersion" content="2575.7">
<style type="text/css">
${sheet.join('\n')}
span.Apple-tab-span {white-space:pre}
</style>
</head>
<body>
${body}</body>
</html>
`;
}

function notion(c, blocks) {
  const marked = (run) => {
    let html = escaped(run.text);
    if (run.code) html = `<code>${html}</code>`;
    if (run.strike) html = `<s>${html}</s>`;
    if (run.underline) html = `<u>${html}</u>`;
    if (run.italic) html = `<em>${html}</em>`;
    if (run.bold) html = `<strong>${html}</strong>`;
    return run.link ? `<a href="${quoted(run.link)}">${html}</a>` : html;
  };
  const runs = (list) => list.map(marked).join('');
  const list = ({ isOrdered, items }) => {
    const tag = isOrdered ? 'ol' : 'ul';
    const isTasks = !isOrdered && c.is(0.2);
    return `<${tag}${isTasks ? ' class="contains-task-list"' : ''}>\n${items.map((item) => `<li${isTasks ? ` class="task-list-item"><input type="checkbox" class="task-list-item-checkbox" disabled${c.is(0.5) ? ' checked' : ''}> ` : '>'}${runs(item.runs)}${item.list ? `\n${list(item.list)}` : ''}</li>\n`).join('')}</${tag}>\n`;
  };
  const block = (b) => {
    if (b.kind === 'heading')
      return `<h${b.level}>${runs(b.runs)}</h${b.level}>\n`;
    if (b.kind === 'list') return list(b);
    if (b.kind === 'rule') return '<hr>\n';
    if (b.kind === 'image')
      return '<p><img src="https://example.org/a.png" alt="Hills"></p>\n';
    if (b.kind === 'code')
      return `<pre><code class="language-${c.pick(['javascript', 'plain text'])}">${escaped(b.lines.join('\n'))}\n</code></pre>\n`;
    if (b.kind !== 'table')
      return c.is(0.1)
        ? `<blockquote>\n<p>${runs(b.runs)}</p>\n</blockquote>\n`
        : `<p>${runs(b.runs)}</p>\n`;
    const row = (cells, tag) =>
      `<tr>\n${cells.map((cell) => `<${tag}>${runs(cell)}</${tag}>\n`).join('')}</tr>\n`;
    return `<table>\n<thead>\n${row(b.rows[0], 'th')}</thead>\n<tbody>\n${b.rows
      .slice(1)
      .map((cells) => row(cells, 'td'))
      .join('')}</tbody>\n</table>\n`;
  };
  return `<meta charset='utf-8'>${blocks.map(block).join('')}<!-- notionvc: 01234567-89ab-cdef-0123-456789abcdef -->`;
}

function code(c) {
  const token = (text, color) =>
    `<span style="color: ${color};">${escaped(text)}</span>`;
  const line = () => {
    if (c.is(0.15)) return '<br>';
    const indent = '    '.repeat(c.below(3));
    return `<div>${token(`${indent}const`, '#569cd6')}${token(' ', '#cccccc')}${token(c.pick(['a', 'list', 'x']), '#4fc1ff')}${token(' = ', '#d4d4d4')}${token(c.pick(['"a & b"', '1 < 2', "'\u00a0'", '[]']), '#ce9178')}${c.is(0.3) ? token(';  ', '#cccccc') : ''}</div>`;
  };
  return `<meta charset='utf-8'><div style="color: #cccccc;background-color: #1f1f1f;font-family: Menlo, Monaco, 'Courier New', monospace;font-weight: normal;font-size: 12px;line-height: 18px;white-space: pre;">${c.some(line, 1, 0.75).join('')}</div>`;
}

const COMPUTED =
  'font-style: normal; font-variant-ligatures: normal; font-variant-caps: normal; letter-spacing: normal; orphans: 2; text-align: start; text-indent: 0px; text-transform: none; widows: 2; word-spacing: 0px; -webkit-text-stroke-width: 0px; white-space: normal; background-color: rgb(255, 255, 255); text-decoration-thickness: initial; text-decoration-style: initial; text-decoration-color: initial;';
function slack(c, blocks) {
  const inherit = 'box-sizing: inherit;';
  const marked = (run) => {
    let html = escaped(run.text);
    if (run.code)
      html = `<code data-stringify-type="code" class="c-mrkdwn__code" style="${inherit} font-size: 12px; white-space: pre-wrap;">${html}</code>`;
    if (run.strike)
      html = `<s data-stringify-type="strike" style="${inherit}">${html}</s>`;
    if (run.italic)
      html = `<i data-stringify-type="italic" style="${inherit}">${html}</i>`;
    if (run.bold)
      html = `<b data-stringify-type="bold" style="${inherit}">${html}</b>`;
    return run.link
      ? `<a target="_blank" class="c-link" data-stringify-link="${quoted(run.link)}" delay="150" data-sk="tooltip_parent" href="${quoted(run.link)}" rel="noopener noreferrer" style="${inherit} color: rgba(var(--sk_highlight,18,100,163),1); text-decoration: none;">${html}</a>`
      : html;
  };
  const runs = (list) => list.map(marked).join('');
  const list = ({ isOrdered, items }, depth = 0) => {
    const tag = isOrdered ? 'ol' : 'ul';
    // Lists in lists follow the one that they are in.
    let html = '',
      open = false;
    for (const item of items) {
      if (!open)
        html += `<${tag} data-stringify-type="${isOrdered ? 'ordered' : 'unordered'}-list" data-list-tree="true" class="p-rich_text_list p-rich_text_list__${isOrdered ? 'ordered' : 'bullet'}" data-indent="${depth}" data-border="0" style="${inherit} margin: 0px; padding: 0px; list-style-type: none;">`;
      open = true;
      html += `<li data-stringify-indent="${depth}" data-stringify-border="0" style="${inherit} margin-left: 28px;">${runs(item.runs)}</li>`;
      if (!item.list) continue;
      html += `</${tag}>${list(item.list, depth + 1)}`;
      open = false;
    }
    return open ? `${html}</${tag}>` : html;
  };
  const block = (b) => {
    if (b.kind === 'list') return list(b);
    if (b.kind === 'code')
      return `<pre class="c-mrkdwn__pre" data-stringify-type="pre" style="${inherit} white-space: pre-wrap; font-size: 12px;"><div class="p-rich_text_block--no-overflow">${b.lines.map(escaped).join('<br>')}</div></pre>`;
    if (!b.runs) return '';
    return `<div class="p-rich_text_section" style="${inherit} color: rgb(29, 28, 29); font-family: Slack-Lato, Slack-Fractions, appleLogo, sans-serif; font-size: 15px; font-weight: 400; ${COMPUTED}">${runs(b.runs)}${c.is(0.3) ? `<span aria-label="&nbsp;" class="c-mrkdwn__br" data-stringify-type="paragraph-break" style="${inherit} display: block; height: 8px;"></span>` : ''}</div>`;
  };
  return `<meta charset='utf-8'>${blocks.map(block).join('')}${c.pick(['', '<br class="Apple-interchange-newline">'])}`;
}

/** What a browser writes of any page. */
function page(c, blocks, isSafari) {
  const size = (run) =>
    run.size ? `font-size: ${run.size}px; ` : 'font-size: medium; ';
  const css = (run = {}) =>
    `style="caret-color: rgb(0, 0, 0); color: rgb(0, 0, 0); font-family: -webkit-standard; ${size(run)}font-weight: ${run.bold ? 700 : 400}; ${COMPUTED}"`;
  const space = isSafari
    ? '<span class="Apple-converted-space">\u00a0</span>'
    : c.pick(['<span>\u00a0</span>', '\u00a0']);
  const marked = (run) => {
    let html = escaped(run.text).replace(/^ | $/g, space);
    if (run.size)
      html = `<span style="font-size: ${run.size}px;">${html}</span>`;
    if (run.code) html = `<code>${html}</code>`;
    if (run.strike) html = `<del>${html}</del>`;
    if (run.italic) html = `<em>${html}</em>`;
    if (run.bold) html = `<strong>${html}</strong>`;
    return run.link
      ? `<a href="${quoted(run.link)}" ${c.is(0.3) ? css(run) : ''}>${html}</a>`
      : html;
  };
  const runs = (list) => list.map(marked).join('');
  const list = ({ isOrdered, items }) => {
    const tag = isOrdered ? 'ol' : 'ul';
    const start = isOrdered && c.is(0.3) ? ` start="${1 + c.below(9)}"` : '';
    return `<${tag}${start} ${css()}>${items.map((item) => `<li>${runs(item.runs)}${item.list ? list(item.list) : ''}</li>`).join(c.pick(['', '\n']))}</${tag}>`;
  };
  const block = (b) => {
    if (b.kind === 'heading')
      return `<h${b.level} ${css()}>${runs(b.runs)}</h${b.level}>`;
    if (b.kind === 'list') return list(b);
    if (b.kind === 'rule') return `<hr ${css()}>`;
    if (b.kind === 'image')
      return `<img src="data:image/png;base64,iVBORw0KGgo=" alt="Hills" ${css()}/>`;
    if (b.kind === 'code')
      return `<pre ${css()}><code>${b.lines.map(escaped).join('\n')}</code></pre>`;
    if (b.kind !== 'table')
      return b.runs.length === 1 && c.is(0.5)
        ? `<span ${css()}>${runs(b.runs)}</span>`
        : `<p ${css()}>${runs(b.runs)}</p>`;
    return `<table ${css()}><tbody>${b.rows.map((row) => `<tr>${row.map((cell) => `<${c.pick(['td', 'td', 'th'])}>${runs(cell)}</td>`.replace(/^<th>(.*)td>$/s, '<th>$1th>')).join('')}</tr>`).join('')}</tbody></table>`;
  };
  return `${isSafari ? '' : "<meta charset='utf-8'>"}${blocks.map(block).join('')}${c.pick(['', '<br class="Apple-interchange-newline">'])}`;
}

const PROGRAMS = {
  googleDocs,
  word,
  excel,
  pages,
  notion,
  code,
  slack,
  chrome: (c, blocks) => page(c, blocks, false),
  safari: (c, blocks) => page(c, blocks, true),
};

/** Breaks HTML at a few places, as programs with mistakes do. */
function broken(c, html) {
  for (let i = 0; i <= c.below(4); i++) {
    const from = c.below(html.length + 1);
    const to = Math.min(html.length, from + c.below(40));
    const part = html.slice(from, to);
    const way = c.next();
    if (way < 0.4) html = html.slice(0, from) + html.slice(to);
    else if (way < 0.6) html = html.slice(0, to) + part + html.slice(to);
    else if (way < 0.9)
      html =
        html.slice(0, from) +
        c.pick([
          '<p>',
          '</p>',
          '</b>',
          '<table>',
          '</table>',
          '</td>',
          '<li>',
          '</ul>',
          '</span>',
          '<b>',
          '"',
          '<',
          '>',
          '&',
          '<!--',
          '-->',
          '</style>',
        ]) +
        html.slice(from);
    else html = html.slice(0, Math.max(200, from));
  }
  // Half of a character can't be on a clipboard.
  return html.toWellFormed();
}
/** What one of the programs writes, which is sometimes broken. */
export function fromProgram(c, mayBreak = true) {
  const html = PROGRAMS[c.pick(Object.keys(PROGRAMS))](c, randomBlocks(c));
  return mayBreak && c.is(0.3) ? broken(c, html) : html;
}
