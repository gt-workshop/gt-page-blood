// Lays paragraphs out with `lines`, and says where everything in them is, as chrome.mjs does.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../../..', import.meta.url));

const AFTER_PARAGRAPH = '\u{10ffff}';
const AFTER_LINE = '\u{10fffe}';
const AFTER_WORD = '\u{10fffd}';
const SPACES = ['collapse', 'keep', 'break', 'lines'];
const BREAKS = ['never', 'word', 'anywhere'];
const ALIGNS = ['start', 'left', 'center', 'right', 'end'];
const BALANCES = ['auto', 'balance', 'pretty'];
const BESIDE = [
  'baseline',
  'middle',
  'top',
  'bottom',
  'text-top',
  'text-bottom',
  'sub',
  'super',
];

/** The bits that `lines.Features` has for features such as `cv01` and `ss01`. */
const formsOf = (forms) =>
  forms.reduce(
    (all, f) => all | (1 << (+f.slice(2) - 1 + (f.startsWith('ss') ? 16 : 0))),
    0
  );

const lookOf = (l) => [
  'look',
  l.family,
  l.weight,
  +l.italic,
  l.size,
  l.spacing,
  ...(l.height === 'normal'
    ? [0, 'normal']
    : typeof l.height === 'string'
      ? [parseFloat(l.height), 'px']
      : [l.height, 'times']),
  +l.tabular,
  +l.ligatures,
  formsOf(l.forms),
  SPACES.indexOf(l.space),
  +l.wraps,
  BREAKS.indexOf(l.breaks),
  l.tab,
];
const alignOf = (align) =>
  typeof align === 'number' ? ['raised', align] : [BESIDE.indexOf(align), 0];

/** The whole text of a paragraph, as `lines` has it. */
export const textOf = (p) =>
  p.parts
    .map((part) => part.text ?? (part.box ? '\ufffc' : part.br ? '\n' : ''))
    .join('');

/** How many bytes there are before each unit of a text. */
function bytesOf(text) {
  const bytes = new Array(text.length + 1).fill(0);
  let sum = 0;
  for (let i = 0; i < text.length; i++) {
    bytes[i] = sum;
    const c = text.codePointAt(i);
    sum += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
    if (c > 0xffff) bytes[++i] = sum;
  }
  bytes[text.length] = sum;
  return bytes;
}

/** What our programs read: a paragraph and everything about it, and what `more` says besides. */
export function write(p, scale, more = []) {
  const r = p.rules;
  const bytes = bytesOf(textOf(p));
  const lines = [
    ['width', p.width],
    [
      'rules',
      ALIGNS.indexOf(r.align),
      r.indent,
      +r.rtl,
      BALANCES.indexOf(r.balance),
      r.lines,
      +r.ellipsis,
      scale,
    ],
    lookOf(p.look),
  ];
  if (p.paint?.stroke) lines.push(['decorated']);
  for (const { text, open, close, box } of p.parts) {
    if (text !== undefined) lines.push(['text', text]);
    else if (open)
      lines.push(lookOf(open.look), [
        'open',
        ...alignOf(open.align),
        open.marginStart,
        open.marginEnd,
        open.start,
        open.end,
        open.over,
        open.under,
        +open.marked,
        +!!open.paint?.stroke,
      ]);
    else if (close) lines.push(['close']);
    else if (box)
      lines.push(['box', box.width, box.height, 0, ...alignOf(box.align)]);
    else lines.push(['break']);
  }
  if (p.selected) {
    // It goes on after the paragraph when it ends behind the text.
    const { from, to, ground, ink } = p.selected;
    const end = bytes[to] ?? bytes.at(-1) + 1;
    lines.push(['select', bytes[from], end, ...ground, ...ink]);
  }
  for (const q of p.questions ?? []) {
    if (q.point) lines.push(['point', ...q.point]);
    else if (q.range) lines.push(['range', ...q.range.map((i) => bytes[i])]);
    else if (q.cursor !== undefined) lines.push(['cursor', bytes[q.cursor]]);
    else if (q.moves)
      lines.push(['moves', bytes[q.moves[0]], ...q.moves.slice(1)]);
    else lines.push(['span', q.span + 1]);
  }
  return (
    [...lines, ...more]
      .map((words) => words.join(AFTER_WORD))
      .join(AFTER_LINE) + AFTER_PARAGRAPH
  );
}

const rectsOf = (words) => words.map((word) => word.split(',').map(Number));

/** The files of our fonts: the upright one for text, the slanted one, and the one for code. */
export const FONTS = [
  'KatagamiText-s.p.0pcx5ymlqbm5x',
  'KatagamiText_Italic-s.p.2k9c1o9it6lv2',
  'KatagamiMono-s.3ab16mv8-q1q8',
].map((name) => join(root, 'apps/page/public/fonts', `${name}.woff2`));

/** Asks the program that `build` made to lay these out, in so many milliseconds if it has to be that fast. */
export function layOut(
  program,
  paragraphs,
  { scale = 2, fonts = FONTS, timeout } = {}
) {
  const dir = mkdtempSync(join(tmpdir(), 'lines-'));
  try {
    const file = join(dir, 'paragraphs.txt');
    writeFileSync(file, paragraphs.map((p) => write(p, scale)).join(''));
    const said = execFileSync(program, [file, ...fonts], {
      encoding: 'utf8',
      maxBuffer: 1 << 30,
      timeout,
    });
    return said
      .split('end\n')
      .slice(0, -1)
      .map((answer, i) => read(answer, paragraphs[i]));
  } finally {
    rmSync(dir, { recursive: true });
  }
}

function read(answer, p) {
  const text = textOf(p);
  const units = new Map();
  bytesOf(text).forEach((byte, i) => {
    // The second half of a character has no place of its own.
    if ((text.charCodeAt(i) & 0xfc00) !== 0xdc00) units.set(byte, i);
  });
  const out = {
    height: 0,
    isCut: false,
    lines: [],
    chars: [],
    answers: [],
    selections: [],
    cuts: [],
  };
  for (const line of answer.split('\n')) {
    const [what, ...words] = line.split(' ');
    if (what === 'height')
      [out.height, out.isCut] = [+words[0], words[1] === 'true'];
    else if (what === 'line') {
      const [from, to, top, height, baseline, left, width] = words.map(Number);
      out.lines.push({
        from: units.get(from),
        to: units.get(to),
        top,
        height,
        baseline,
        left,
        width,
      });
    } else if (what === 'char')
      out.chars.push([units.get(+words[0]), rectsOf(words.slice(1))]);
    else if (what === 'point') out.answers.push(units.get(+words[0]));
    else if (what === 'range' || what === 'span' || what === 'cursor')
      out.answers.push(rectsOf(words));
    else if (what === 'moves')
      out.answers.push(words.map((word) => units.get(+word)));
    else if (what === 'selection') out.selections.push(rectsOf(words));
    else if (what === 'cut') out.cuts.push(rectsOf(words));
    else if (what === 'extent') out.extent = words.map(Number);
  }
  return out;
}

/** Builds one of our programs, with the SANITIZER that somebody asks for, and gives its path. */
export function build(name, out) {
  const { BLOOD = 'blood', SANITIZER } = process.env;
  const watch = SANITIZER ? [`--${SANITIZER}`] : [];
  execFileSync(BLOOD, ['build', name, '--dev', ...watch, '-o', out], {
    cwd: root,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  return out;
}
