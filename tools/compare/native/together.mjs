// Puts the results of several runs of ./compare.mjs into one report, such as the parts that GitHub's machines play side by
// side.
//
//   node tools/compare/native/together.mjs DIR REPORT.html
//
// DIR has a folder for each run. REPORT.html is a page with pictures of what differs, and a shorter report in Markdown
// goes to the standard output. Fails if a part is missing, or if the program ended in the middle of a scene.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  cell,
  html,
  longest,
  readRuns,
  shorten,
  writePage,
} from '../report.mjs';
import {
  callsOf,
  FEW,
  groupTable,
  numbersOf,
  purposes,
  reasons,
  title,
  wordsFor,
} from './results.mjs';

/** How many of the most frequent differences the report names, and how many lines of each moment the page shows. */
const MOST_KINDS = 60;
const MOST_LINES = 12;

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

const isHeard = runs.some((run) => run.isHeard);
const calls = callsOf(isHeard);
const headline = `${total.same} of ${total.moments} moments ${calls.same.toLowerCase()} in the native window`;
const numbers = [
  total.slight &&
    `${total.slight} more hardly differ (nothing is elsewhere, and fewer than ${FEW} pixels are different)`,
  total.meant && `${total.meant} differ on purpose`,
  `${total.count} ${calls.things.toLowerCase()}, of which ${total.moved} are ${calls.others.toLowerCase()}`,
  `${runs.reduce((all, run) => all + run.scenes, 0)} scenes`,
  total.stopped && `${total.stopped} stopped early`,
  !isHeard &&
    `${total.middle.toFixed(2)}% of the pixels differ at all in the middle, ${total.most.toFixed(2)}% at most`,
  longest(runs),
].filter(Boolean);

/**
 * The same difference at another place, and as many or as few pixels at the same thing, are the same kind. So is the same
 * of two things that a screen reader hears.
 */
const kindOf = (line) =>
  isHeard
    ? line.split(': ')[0]
    : line
        .replace(/^\d+ pixels differ in [\d. -]+/, 'pixels')
        .replaceAll(/-?\d+(?:\.\d+)?/g, '#');
const kinds = new Map();
for (const one of found) {
  const { places, pixels } = wordsFor(one);
  const own = Map.groupBy([...places, ...pixels], kindOf);
  for (const [kind, [line]] of own) {
    const known = kinds.getOrInsertComputed(kind, () => ({
      ...{ count: 0, alone: 0 },
      ...{ line, one },
    }));
    known.count++;
    // Without this one, the moment would look the same.
    if (own.size === 1) known.alone++;
  }
}
const frequent = [...kinds.values()]
  .toSorted((a, b) => b.count - a.count || b.alone - a.alone)
  .slice(0, MOST_KINDS);

/** Numbers stand at the right, and words at the left. */
const inMarkdown = ([head, ...rows]) =>
  [
    head,
    head.map((_, i) =>
      rows.some((row) => typeof row[i] === 'number') ? '---:' : '---'
    ),
    ...rows,
  ].map((row) => `| ${row.map((one) => cell(String(one))).join(' | ')} |`);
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

const { head, rows } = groupTable(moments, stopped, calls);
const tables = [
  { about: 'By group', table: [head, ...rows] },
  {
    about: 'What differs most often, with an example',
    table: [
      ['What', 'Moments', 'Only this', 'For example in'],
      ...frequent.map(({ count, alone, line, one }) => [
        shorten(line),
        ...[count, alone || ''],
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
            () => readFileSync(`${one.file}.${kind}.part.png`),
          ])
        ),
      };
    }),
});
const isBroken = stopped.some(({ why }) =>
  why.startsWith('The window is gone')
);
process.exitCode = !runs.length || gaps || isBroken ? 1 : 0;
