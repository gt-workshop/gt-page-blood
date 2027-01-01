// Puts the results of several runs of ./compare.mjs into one report, such as the parts that GitHub's machines play side by
// side.
//
//   node tools/compare/native/together.mjs DIR REPORT.html
//
// DIR has a folder for each run. REPORT.html is a page with pictures of what differs, and a shorter report in Markdown
// goes to the standard output. Fails if a part is missing, or if the program ended in the middle of a scene.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crop } from '../picture.mjs';
import {
  cell,
  html,
  longest,
  readRuns,
  shorten,
  writePage,
} from '../report.mjs';
import {
  groupTable,
  numbersOf,
  purposes,
  reasons,
  title,
  wordsFor,
} from './results.mjs';

/** How many of the most frequent differences the report names, and how many lines of each moment the page shows. */
const MOST_KINDS = 40;
const MOST_LINES = 12;
/** How much around a difference its pictures show, in points, and how many pixels there are to a point. */
const AROUND = 48;
const SCALE = 2;

const [folder, page] = process.argv.slice(2);
if (!page) {
  console.error('Say where the results are, and where the report goes.');
  process.exit(1);
}
const { runs, gaps } = readRuns(folder);
const moments = runs.flatMap(({ path, moments: own }) =>
  own.map((one) => ({ ...one, file: join(path, one.path) }))
);
const stopped = runs.flatMap((run) => run.stopped);
const total = numbersOf(moments, stopped);
const found = moments.filter(({ isSame, why }) => !isSame && !why);

const headline = `${total.same} of ${total.moments} moments look the same in the native window`;
const numbers = [
  total.meant && `${total.meant} differ on purpose`,
  `${total.count} boxes and texts, of which ${total.moved} are elsewhere`,
  `${runs.reduce((all, run) => all + run.scenes, 0)} scenes`,
  total.stopped && `${total.stopped} stopped early`,
  `${total.middle.toFixed(2)}% of the pixels differ at all in the middle, ${total.most.toFixed(2)}% at most`,
  longest(runs),
].filter(Boolean);

/** The same difference at another place, or with other words in it, is the same kind. */
const kindOf = (line) =>
  line
    .replace(/^\d+ pixels differ in [\d. -]+/, 'pixels')
    .replaceAll(/“[^”]*”/g, '“…”')
    .replaceAll(/-?\d+(?:\.\d+)?/g, '#');
const kinds = new Map();
for (const one of found) {
  const { places, pixels } = wordsFor(one);
  const own = Map.groupBy([...places, ...pixels], kindOf);
  for (const [kind, [line]] of own) {
    const known = kinds.getOrInsertComputed(kind, () => ({
      count: 0,
      line,
      one,
    }));
    known.count++;
  }
}
const frequent = [...kinds.values()]
  .toSorted((a, b) => b.count - a.count)
  .slice(0, MOST_KINDS);

const inMarkdown = ([head, ...rows]) =>
  [head, head.map((_, i) => (i ? '---:' : '---')), ...rows].map(
    (row) => `| ${row.map((one) => cell(String(one))).join(' | ')} |`
  );
const inHtml = ([head, ...rows]) =>
  `<table><tr>${head.map((one) => `<th>${html(one)}</th>`).join('')}</tr>${rows
    .map(
      (row) =>
        `<tr>${row
          .map(
            (one) =>
              `<td${typeof one === 'number' ? ' class="number"' : ''}>${html(String(one))}</td>`
          )
          .join('')}</tr>`
    )
    .join('')}</table>`;

const { head, rows } = groupTable(moments, stopped);
const tables = [
  { about: 'By group', table: [head, ...rows] },
  {
    about: 'What differs most often, with an example',
    table: [
      ['What', 'Moments', 'For example in'],
      ...frequent.map(({ count, line, one }) => [
        shorten(line),
        count,
        title(one),
      ]),
    ],
  },
  {
    about: 'Why scenes stopped early',
    table: [
      ['Why', 'Scenes', 'For example'],
      ...reasons(stopped).map(([why, those]) => [
        shorten(why),
        those.length,
        title(those[0]),
      ]),
    ],
  },
].filter(({ table }) => table.length > 1);
const meant = purposes(moments);

console.log(
  [
    `# ${headline}`,
    '',
    ...(gaps ? [`**${gaps}**`, ''] : []),
    `${numbers.join(', ')}.`,
    ...tables.flatMap(({ about, table }) => [
      '',
      `## ${about}`,
      '',
      ...inMarkdown(table),
    ]),
    ...(meant.length
      ? ['', '## On purpose', '', ...meant.map((line) => `- ${line}`)]
      : []),
  ].join('\n')
);

/** The part of a picture in which something differs, with a little around it. */
function part({ areas }) {
  const sides = areas.map(({ rect: [x, y, w, h] }) => [x, y, x + w, y + h]);
  const [left, top] = [0, 1].map((i) =>
    Math.min(...sides.map((one) => one[i]))
  );
  const [right, bottom] = [2, 3].map((i) =>
    Math.max(...sides.map((one) => one[i]))
  );
  return {
    x: (left - AROUND) * SCALE,
    y: (top - AROUND) * SCALE,
    width: (right - left + 2 * AROUND) * SCALE,
    height: (bottom - top + 2 * AROUND) * SCALE,
  };
}
const size = ({ areas }) => areas.reduce((all, { count }) => all + count, 0);
// The page has no room for the pictures of all moments, so the clearest of each group come first, then the next ones.
const ranked = [...Map.groupBy(found, ({ group }) => group).values()].flatMap(
  (own) =>
    own
      .toSorted((a, b) => size(b) - size(a))
      .map((one, rank) => ({ one, rank }))
);
writePage(page, {
  headline,
  top: [
    `<p>${html(gaps)}</p>`,
    `<p>${html(numbers.join(', '))}.</p>`,
    ...tables.map(
      ({ about, table }) => `<h2>${html(about)}</h2>\n${inHtml(table)}`
    ),
    `<ul>${meant.map((line) => `<li>${html(line)}</li>`).join('')}</ul>`,
    '<h2>What differs, the clearest of each group first</h2>',
  ].join('\n'),
  sections: ranked
    .toSorted((a, b) => a.rank - b.rank)
    .map(({ one }) => {
      const { places, pixels } = wordsFor(one);
      const lines = [...places, ...pixels];
      const names = one.areas.length
        ? {
            original: 'original',
            native: 'native window',
            difference: 'difference',
          }
        : {};
      return {
        title: title(one),
        lines: [
          ...lines.slice(0, MOST_LINES),
          ...(lines.length > MOST_LINES
            ? [`… and ${lines.length - MOST_LINES} more`]
            : []),
        ],
        pictures: Object.fromEntries(
          Object.entries(names).map(([kind, name]) => [
            name,
            () => crop(readFileSync(`${one.file}.${kind}.png`), part(one)),
          ])
        ),
      };
    }),
});
const isBroken = stopped.some(({ why }) =>
  why.startsWith('The window is gone')
);
process.exitCode = !runs.length || gaps || isBroken ? 1 : 0;
