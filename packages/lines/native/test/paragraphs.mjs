// Random paragraphs: texts from real documents and in many languages, all kinds of signs and spaces, mixed looks, boxes
// and every rule that our stylesheets use.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chance } from '../../../../tools/bloodjs/test/chance.mts';
import { root } from './ours.mjs';

/** Random numbers that are the same for the same seed. */
export function randomFrom(seed) {
  const chance = new Chance(seed);
  const next = () => chance.next();
  const r = {
    next,
    /** A whole number below `n`. */
    below: (n) => Math.floor(next() * n),
    between: (a, b) => a + next() * (b - a),
    chance: (share) => next() < share,
    of: (list) => list[Math.floor(next() * list.length)],
    /** One of these, by how often each should come: `[[3, a], [1, b]]`. */
    mostly: (choices) => {
      let left = next() * choices.reduce((sum, [weight]) => sum + weight, 0);
      for (const [weight, value] of choices)
        if ((left -= weight) < 0) return value;
      return choices.at(-1)[1];
    },
  };
  return r;
}

const FILES = [
  'apps/docs/content/grader/api.md',
  'apps/docs/content/grader/checks.md',
  'apps/docs/content/grader/index.md',
  'apps/docs/content/page/documents.md',
  'apps/docs/content/page/google-docs.md',
  'apps/docs/content/page/index.md',
  'apps/docs/content/page/writing.md',
  'npm/grader/evals/README.md',
  'npm/en/README.md',
];
/** Every line of our documentation that has some text. */
export const LINES = FILES.flatMap((file) =>
  readFileSync(join(root, file), 'utf8').split('\n')
).filter((line) => line.trim().length > 20);

/** The first article of the Universal Declaration of Human Rights, and a few other sentences. */
export const LANGUAGES = {
  latin: [
    'Alle Menschen sind frei und gleich an Würde und Rechten geboren. Sie sind mit Vernunft und Gewissen begabt.',
    'Tous les êtres humains naissent libres et égaux en dignité et en droits. « Vraiment ? » dit-elle ; « oui ! »',
    'Wszyscy ludzie rodzą się wolni i równi pod względem swej godności i swych praw.',
    'Tất cả mọi người sinh ra đều được tự do và bình đẳng về nhân phẩm và quyền.',
    'Bütün insanlar hür, haysiyet ve haklar bakımından eşit doğarlar. İstanbul’da ılık bir gün.',
    'Todos los seres humanos nacen libres e iguales en dignidad y derechos. ¿Verdad? ¡Claro!',
  ],
  greek: [
    'Όλοι οι άνθρωποι γεννιούνται ελεύθεροι και ίσοι στην αξιοπρέπεια και τα δικαιώματα.',
  ],
  cyrillic: [
    'Все люди рождаются свободными и равными в своём достоинстве и правах. Они наделены разумом — и совестью.',
    'Всі люди народжуються вільними і рівними у своїй гідності та правах.',
  ],
  chinese: [
    '人人生而自由，在尊严和权利上一律平等。他们赋有理性和良心，并应以兄弟关系的精神相对待。',
    '“你好！”她说：（真的吗？）《红楼梦》是一部小说……还有 3 个 apples。',
  ],
  japanese: [
    'すべての人間は、生まれながらにして自由であり、かつ、尊厳と権利とについて平等である。',
    'ちょっと待ってください！「コンピューター」ってなに？　トーキョーへ行く。',
  ],
  korean: [
    '모든 인간은 태어날 때부터 자유로우며 그 존엄과 권리에 있어 동등하다.',
  ],
  thai: [
    'มนุษย์ทั้งหลายเกิดมามีอิสระและเสมอภาคกันในเกียรติศักดิ์และสิทธิ ต่างมีเหตุผลและมโนธรรม และควรปฏิบัติต่อกันด้วยเจตนารมณ์แห่งภราดรภาพ',
    'เด็กๆ ชอบเล่นฟุตบอลในสนามทุกวัน กรุงเทพฯ มี 50 เขต และ iPhone ราคา 1,234.50 บาท (โดยประมาณ)',
  ],
  lao: [
    'ມະນຸດເກີດມາມີສິດເສລີພາບ ແລະ ສະເໝີໜ້າກັນໃນທາງກຽດຕິສັກ ແລະ ທາງສິດດ້ວຍມະນຸດມີສະຕິສຳປັດຊັນຍະ(ຮູ້ດີຮູ້ຊົ່ວ)ແລະມີມະໂນທຳຈື່ງຕ້ອງປະພຶດຕົນຕໍ່ກັນໃນທາງພີ່ນ້ອງ.',
  ],
  khmer: [
    'មនុស្សទាំងអស់ កើតមកមានសេរីភាព និងសមភាព ក្នុងផ្នែកសេចក្ដីថ្លៃថ្នូរនិងសិទ្ធិ។ មនុស្ស មានវិចារណញ្ញាណនិងសតិសម្បជញ្ញៈជាប់ពីកំណើត ហើយគប្បីប្រព្រឹត្ដចំពោះគ្នាទៅវិញទៅមកក្នុងស្មារតីភាតរភាពជាបងប្អូន។',
  ],
  burmese: [
    'လူတိုင်းသည် တူညီ လွတ်လပ်သော ဂုဏ်သိက္ခာဖြင့် လည်းကောင်း၊ တူညီလွတ်လပ်သော အခွင့်အရေးများဖြင့် လည်းကောင်း၊ မွေးဖွားလာသူများ ဖြစ်သည်။',
    'ကျွန်တော်သည်ကျောင်းတွင်မြန်မာစာကိုသင်ယူနေပါသည်။',
  ],
  indic: [
    'सभी मनुष्यों को गौरव और अधिकारों के मामले में जन्मजात स्वतन्त्रता और समानता प्राप्त है।',
    'সমস্ত মানুষ স্বাধীনভাবে সমান মর্যাদা এবং অধিকার নিয়ে জন্মগ্রহণ করে।',
  ],
  arabic: [
    'يولد جميع الناس أحرارا متساوين في الكرامة والحقوق. وقد وهبوا عقلا وضميرا.',
    'تبلغ التكلفة 1,234.50 دولار (تقريبا) في 2024.',
  ],
  hebrew: [
    'כל בני האדם נולדו בני חורין ושווים בערכם ובזכויותיהם. המחיר הוא 1,234.50 ש"ח (בערך).',
  ],
  emoji: ['Well done 👍🏽 to the 👩‍👩‍👧‍👦 in 🇩🇪 and 🇯🇵! ❤️ 1️⃣ ⌚ ☎ ✅ 😀😀😀 ok'],
};

const SIGNS = [
  '.',
  ',',
  ';',
  ':',
  '!',
  '?',
  '…',
  '-',
  '--',
  '–',
  '—',
  '/',
  '\\',
  '|',
  '(',
  ')',
  '[',
  ']',
  '{',
  '}',
  '<',
  '>',
  '"',
  "'",
  '“',
  '”',
  '‘',
  '’',
  '«',
  '»',
  '#',
  '$',
  '€',
  '%',
  '&',
  '*',
  '+',
  '=',
  '@',
  '^',
  '_',
  '`',
  '~',
  '->',
  '=>',
  '<=',
  '!=',
  '::',
  '//',
  '°',
  '§',
  '©',
  '™',
  '±',
  '×',
  '÷',
  '≈',
  '→',
  '←',
  '•',
  '½',
  '²',
  '₂',
  '№',
  '、',
  '。',
  '「',
  '」',
  '（',
  '）',
  '\u2011',
  '\u2010',
];
const SPACES = [
  ' ',
  '  ',
  '   ',
  '\t',
  '\n',
  ' \n ',
  '\u00a0',
  '\u2009',
  '\u202f',
  '\u3000',
  '\u200b',
  '\u00ad',
  '\u2060',
  '\u200d',
  '\u200c',
  '\ufeff',
];
const LONG = [
  'https://www.example.com/a/very/long/path?with=some&query=parameters#and-a-fragment',
  'https://docs.google.com/document/d/1aBcDeFgHiJkLmNoPqRsTuVwXyZ0123456789/edit?tab=t.0',
  'someone.with.a.long.name+tag@mail.example.co.uk',
  '/Users/someone/Library/Application Support/GT Page/library.json',
  'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft',
  'pneumonoultramicroscopicsilicovolcanoconiosis',
  'aVeryLongIdentifierInCamelCase.withProperties[0].andCalls(argument, another)',
  'snake_case_names_are_long_too_and_never_break',
  'super\u00adcali\u00adfragi\u00adlistic\u00adexpi\u00adali\u00addocious',
  '1234567890123456789012345678901234567890',
  '192.168.100.200:8080',
];

/** A text with words, signs and spaces in an order that nobody would write. */
function soup(r, words) {
  let out = '';
  for (let n = 1 + r.below(25); n > 0; n--) {
    out += r.mostly([
      [6, r.of(words)],
      [3, r.of(SIGNS)],
      [1, r.of(LONG)],
      [1, r.of(words).toUpperCase()],
    ]);
    out += r.mostly([
      [6, ' '],
      [2, ''],
      [1, r.of(SPACES)],
    ]);
  }
  return out;
}

/** What may be in the paragraphs, for runs that look for one kind of difference. */
export const ALL = {
  languages: Object.keys(LANGUAGES),
  /** Without the lines of our documentation between them. */
  alone: false,
  odd: true,
  spans: true,
  boxes: true,
  breaks: true,
  spaces: true,
  ligatures: true,
  spacing: true,
  aligns: true,
  cut: true,
  balance: true,
  indent: true,
  normal: true,
  rtl: true,
  bright: true,
  paint: false,
  moves: false,
};
/** Nothing but plain text, for runs that only want some of it. */
export const NONE = Object.fromEntries(
  Object.keys(ALL).map((kind) => [kind, kind === 'languages' ? [] : false])
);

function textOf(r, kinds) {
  const words = r.of(LINES).split(/\s+/);
  const choices = kinds.alone ? [] : [[6, () => r.of(LINES).trim()]];
  if (kinds.odd)
    choices.push([2, () => soup(r, words)], [0.5, () => r.of(LONG)]);
  if (kinds.languages.length)
    choices.push([3, () => r.of(LANGUAGES[r.of(kinds.languages)])]);
  let text = r.mostly(choices)();
  while (r.chance(0.3))
    text += r.of([' ', ' ', '', '\n']) + r.mostly(choices)();
  return text.length < 900
    ? text
    : text.slice(
        0,
        endsOf(text).findLast((end) => end <= 900)
      );
}

function lookOf(r, kinds, base) {
  // Chrome can take the letters of a font for those of another size that is only a hundredth of a pixel away, if it has
  // drawn that before. So sizes are a tenth apart.
  const size = r.mostly([
    [4, r.of([11, 12, 12.5, 13, 14, 15, 16, 17, 18, 20, 24, 30, 36])],
    [1, Math.round(r.between(8, 48) * 10) / 10],
  ]);
  const family = +r.chance(0.2);
  const spacing =
    kinds.spacing && r.chance(0.3)
      ? Math.round(
          size *
            r.of([
              -0.058, -0.03, -0.022, -0.011, -0.006, 0.01, 0.02, 0.05, 0.1,
            ]) *
            1000
        ) / 1000
      : 0;
  const look = {
    family,
    size,
    spacing,
    weight: r.of(
      family ? [400, 500, 600, 700] : [400, 400, 450, 500, 550, 600, 650, 700]
    ),
    italic: !family && r.chance(0.15),
    height: r.mostly([
      [4, r.of([1, 1.1, 1.2, 1.35, 1.4, 1.5, 1.6, 1.75])],
      [1, `${r.of([14, 16, 18, 20, 24, 30])}px`],
      [kinds.normal ? 1 : 0, 'normal'],
    ]),
    tabular: r.chance(0.1),
    ligatures: kinds.ligatures ? r.chance(0.5) : false,
    forms:
      kinds.ligatures && r.chance(0.1)
        ? r.of([['cv05'], ['cv11', 'ss01']])
        : [],
    // The cursor only is where somebody writes.
    space: kinds.moves
      ? r.mostly([
          [3, 'break'],
          [1, 'keep'],
        ])
      : kinds.spaces
        ? r.mostly([
            [5, 'collapse'],
            [2, 'keep'],
            [3, 'break'],
            [0.5, 'lines'],
          ])
        : 'collapse',
    wraps: kinds.spaces ? r.chance(0.92) : true,
    breaks: kinds.spaces
      ? r.mostly([
          [2, 'never'],
          [2, 'word'],
          [2, 'anywhere'],
        ])
      : 'never',
    tab: r.of([8, 2, 4]),
  };
  // What is inside of an element mostly looks as the element does.
  return base
    ? {
        ...base,
        ...Object.fromEntries(
          Object.entries(look).filter(([key]) =>
            ['space', 'wraps', 'breaks', 'tab'].includes(key)
              ? !kinds.moves && r.chance(0.05)
              : r.chance(0.3)
          )
        ),
      }
    : look;
}

const alignOf = (r) =>
  r.mostly([
    [6, 'baseline'],
    [1, 'middle'],
    [0.5, 'top'],
    [0.3, 'bottom'],
    [0.3, 'text-top'],
    [0.3, 'text-bottom'],
    [0.3, 'sub'],
    [0.3, 'super'],
    [1, r.of([1, -1, 2, -3.5])],
  ]);

const COLORS = [
  [0, 0, 0],
  [200, 30, 30],
  [30, 90, 200],
  [110, 110, 110],
];
/** The colors of an element, and the lines that it draws under and through its text. */
const paintOf = (r) => ({
  color: r.chance(0.3) ? r.of(COLORS) : null,
  fill: r.chance(0.3) ? [225 + r.below(30), 235, 255 - r.below(30)] : null,
  stroke: r.chance(0.6)
    ? {
        ...r.mostly([
          [4, { under: true, through: false }],
          [2, { under: false, through: true }],
          [1, { under: true, through: true }],
        ]),
        offset: r.of([null, null, 2, 3, 4, 0, -1, 1.25]),
        color: r.of(COLORS),
      }
    : null,
});

const LETTERS = new Intl.Segmenter('en', { granularity: 'grapheme' });
/** Where every letter of a text ends, as people see them. */
export const endsOf = (text) =>
  [...LETTERS.segment(text)].map(
    ({ index, segment }) => index + segment.length
  );

/** The text in parts: some of it in elements with looks of their own, with boxes and line breaks between. */
function partsOf(r, kinds, text, look, depth = 0) {
  const parts = [];
  // Nobody makes half of an emoji bold, or an accent or the vowel of a syllable without its letter. Two Arabic letters that
  // are drawn as one have no edge between them in Chrome when they are in two texts.
  const ends = endsOf(text).filter(
    (end) =>
      !/^ل[اأإآ]/.test(text.slice(end - 1)) && !/^\p{M}/u.test(text.slice(end))
  );
  let from = 0;
  while (from < text.length) {
    const wanted =
      depth < 3 && (kinds.spans || kinds.boxes || kinds.breaks)
        ? from + 1 + r.below(r.of([4, 30, 200]))
        : text.length;
    const to = ends.find((end) => end >= wanted) ?? text.length;
    const some = text.slice(from, to);
    from = to;
    if (kinds.spans && depth < 3 && r.chance(0.3)) {
      const own = lookOf(r, kinds, look);
      const padded = r.chance(0.3);
      const side = () => (padded ? r.of([0, 2, 4, 5.5]) : 0);
      const open = {
        look: own,
        align: r.chance(0.2) ? alignOf(r) : 'baseline',
        marginStart: padded && r.chance(0.3) ? r.of([1, 3, -1]) : 0,
        marginEnd: padded && r.chance(0.3) ? 2 : 0,
        start: side(),
        end: side(),
        over: side(),
        under: side(),
        marked: r.chance(0.2),
      };
      if (kinds.paint && r.chance(0.7)) {
        open.paint = paintOf(r);
        open.marked = !!open.paint.fill;
      }
      parts.push({ open }, ...partsOf(r, kinds, some, own, depth + 1), {
        close: true,
      });
    } else parts.push({ text: some });
    if (kinds.boxes && r.chance(0.08))
      parts.push({
        box: {
          width: r.of([16, 20, 40.5, 120, 300]),
          height: r.of([10, 16, 24, 80]),
          align: alignOf(r),
        },
      });
    if (kinds.breaks && r.chance(0.05)) parts.push({ br: true });
  }
  return parts;
}

const widthOfSpace = ({ family, size, spacing }) =>
  size * (family ? 0.625 : 0.25) + Math.max(spacing, 0);
const widestSpace = (look, parts) =>
  Math.max(
    ...[look, ...parts.flatMap(({ open }) => open?.look ?? [])].map(
      widthOfSpace
    )
  );

/**
 * Where Chrome has to know the end of a line exactly, it measures the last letters again without the space behind them. If
 * an element ends there, it takes the letter spacing of the text around it by mistake, and ours doesn't. So all letters of
 * such a paragraph are equally far apart.
 */
function withOneSpacing(p) {
  const spans = p.parts.flatMap(({ open }) => open ?? []);
  const looks = [p.look, ...spans.map(({ look }) => look)];
  const isExact =
    !['start', 'left'].includes(p.rules.align) ||
    [p, ...spans].some(({ marked, paint }) => marked || paint?.stroke);
  if (isExact && looks.some(({ spacing }) => spacing !== p.look.spacing))
    for (const look of looks) look.spacing = 0;
  return p;
}

/** A paragraph: its width, the rules for all of it, its look, its parts, and what is asked about it. */
export function paragraphOf(r, kinds = ALL) {
  const look = lookOf(r, kinds);
  const parts = partsOf(r, kinds, textOf(r, kinds), look);
  // Nothing but spaces has no line in Chrome, and one in ours, where somebody can write.
  if (!parts.some((part) => part.box || part.br || /\S/.test(part.text ?? '')))
    parts.push({ text: 'a' });
  const text = parts
    .map((part) => part.text ?? (part.box || part.br ? ' ' : ''))
    .join('');
  const length = text.length;
  const balance = !kinds.balance
    ? 'auto'
    : r.mostly([
        [kinds.balance === 'often' ? 0 : 6, 'auto'],
        [1, 'balance'],
        [1, 'pretty'],
      ]);
  // Only texts of a few lines are balanced.
  const wanted =
    balance !== 'auto' && r.chance(0.8)
      ? (length * look.size * 0.5) / r.between(1.2, 7)
      : r.mostly([
          [1, r.between(0, 30)],
          [3, r.between(30, 200)],
          [5, r.between(200, 800)],
          [1, r.of([680, 720, 240])],
        ]);
  // Where somebody writes, Chrome leaves a line empty behind a space at the
  // start of a paragraph that is narrower than this space. None of ours is.
  const width = kinds.moves
    ? Math.max(wanted, widestSpace(look, parts))
    : wanted;
  const questions = [];
  for (let n = 0; n < 6; n++)
    questions.push({
      point: [
        Math.round(r.between(-10, width + 20)),
        Math.round(r.between(-5, 400)),
      ],
    });
  /** A place in the text that isn't between the halves of a character. */
  const place = () => {
    const at = r.below(length + 1);
    return /[\udc00-\udfff]/.test(text[at] ?? '') ? at + 1 : at;
  };
  for (let n = 0; n < 4; n++) {
    const [a, b] = [place(), place()].sort((x, y) => x - y);
    if (a < b) questions.push({ range: [a, b] });
  }
  const STEPS = ['left', 'right', 'up', 'down', 'start', 'end'];
  const ends = kinds.moves ? [0, ...endsOf(text)] : [];
  for (let n = 0; kinds.moves && n < 6; n++)
    questions.push({
      moves: [r.of(ends), ...Array.from({ length: 12 }, () => r.of(STEPS))],
    });
  // Chrome has a box only for elements that take room or have a background.
  const spans = parts.filter((part) => part.open).map((part) => part.open);
  const boxes = spans.flatMap((s, i) =>
    s.marked ||
    s.marginStart ||
    s.marginEnd ||
    s.start ||
    s.end ||
    s.over ||
    s.under
      ? [i]
      : []
  );
  for (let n = 0; n < Math.min(boxes.length, 3); n++)
    questions.push({ span: r.of(boxes) });
  const paint = kinds.paint ? { ...paintOf(r), fill: null } : undefined;
  return withOneSpacing({
    width: Math.round(width * 100) / 100,
    paint,
    rules: {
      align: kinds.aligns
        ? r.mostly([
            [5, 'start'],
            [1, 'left'],
            [2, 'center'],
            [1, 'right'],
            [0.5, 'end'],
          ])
        : 'start',
      indent: kinds.indent && r.chance(0.15) ? r.of([20, -12.5, 7.3]) : 0,
      rtl: kinds.rtl ? r.chance(0.15) : false,
      balance,
      lines: kinds.cut && r.chance(0.1) ? 1 + r.below(4) : 0,
      ellipsis: kinds.cut && r.chance(0.1),
    },
    look,
    parts,
    questions,
  });
}
