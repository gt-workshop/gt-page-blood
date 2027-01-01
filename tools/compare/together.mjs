// Puts the results of several runs into one report, such as the parts that GitHub's machines play side by side.
//
//   node tools/compare/together.mjs DIR REPORT.html
//
// DIR has a folder for each run. REPORT.html is a page with the pictures of everything that differs, and a table of the
// same in Markdown goes to the standard output. Fails if something differs that isn't meant to, or if a part is missing.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  cell,
  html,
  longest,
  readRuns,
  shorten,
  writePage,
} from './report.mjs';

/** GitHub shows no more than a megabyte of a summary, and nobody reads a longer table. */
const MOST_ROWS = 200;

const [folder, page] = process.argv.slice(2);
if (!page) {
  console.error('Say where the results are, and where the report goes.');
  process.exit(1);
}
const { runs, gaps } = readRuns(folder);
const sum = (name) => runs.reduce((all, run) => all + run[name], 0);

// A scene is in one part only, so its moments stay in their order.
const found = runs
  .flatMap(({ path, found: own }) => own.map((one) => ({ path, ...one })))
  .sort((a, b) => a.scene.localeCompare(b.scene));
const meant = new Map();
for (const [about, number] of runs.flatMap((run) => run.meant))
  meant.set(about, (meant.get(about) ?? 0) + number);
const onPurpose = [...meant.values()].reduce((all, one) => all + one, 0);

const headline = `${sum('same')} of ${sum('scenes')} scenes are the same`;
const numbers = [
  sum('different') && `${sum('different')} differ`,
  sum('failed') && `${sum('failed')} stopped early`,
  onPurpose && `${onPurpose} differ on purpose`,
  `${sum('captures')} captures of each version`,
  longest(runs),
].filter(Boolean);

const title = ({ scene, moment }) =>
  [scene, moment].filter(Boolean).join(' › ');
const list = [...meant].map(([about, number]) => `- ${number} in ${about}`);
const table = [
  `# ${headline}`,
  '',
  ...(gaps ? [`**${gaps}**`, ''] : []),
  `${numbers.join(', ')}.`,
  '',
  ...(found.length
    ? [
        '| Moment | What differs |',
        '| --- | --- |',
        ...found.slice(0, MOST_ROWS).map((one) => {
          const said = one.said.slice(0, 4).map(shorten).map(cell);
          return `| ${cell(title(one))} | ${said.join('<br>')} |`;
        }),
      ]
    : []),
  found.length > MOST_ROWS
    ? `\nAnd ${found.length - MOST_ROWS} more moments, which are in the page with the pictures.`
    : '',
  ...(list.length ? ['', 'On purpose:', '', ...list] : []),
].filter((line) => typeof line === 'string');
console.log(table.join('\n'));

writePage(page, {
  headline,
  top: [
    `<p>${html(gaps)}</p>`,
    `<p>${html(numbers.join(', '))}.</p>`,
    `<ul>${list.map((line) => `<li>${html(line.slice(2))}</li>`).join('')}</ul>`,
  ].join('\n'),
  sections: found.map(({ path, recipe = [], said, pictures, ...one }) => ({
    title: title(one),
    lines: [...recipe, ...said],
    pictures: Object.fromEntries(
      Object.entries(pictures).map(([name, file]) => [
        name,
        () => readFileSync(join(path, file)),
      ])
    ),
  })),
});
process.exitCode =
  !runs.length || gaps || sum('different') || sum('failed') ? 1 : 0;
