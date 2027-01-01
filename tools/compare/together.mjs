// Puts the results of several runs into one report, such as the parts that GitHub's machines play side by side.
//
//   node tools/compare/together.mjs DIR REPORT.html
//
// DIR has a folder for each run. REPORT.html is a page with the pictures of everything that differs, and a table of the
// same in Markdown goes to the standard output. Fails if something differs that isn't meant to, or if a part is missing.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** GitHub shows no more than a megabyte of a summary, and nobody reads a longer table. */
const MOST_ROWS = 200;
/** How many bytes of pictures the page has at most. All of them stay in the files of their run. */
const MOST_PICTURES = 60_000_000;

const [folder, page] = process.argv.slice(2);
if (!page) {
  console.error('Say where the results are, and where the report goes.');
  process.exit(1);
}
const runs = readdirSync(folder)
  .map((name) => join(folder, name))
  .filter((path) => existsSync(join(path, 'results.json')))
  .map((path) => ({
    path,
    ...JSON.parse(readFileSync(join(path, 'results.json'), 'utf8')),
  }));

const sum = (name) => runs.reduce((all, run) => all + run[name], 0);
/** The parts that didn't get to their end. */
const expected = Math.max(
  0,
  ...runs.map(({ part }) => Number(part?.split('/')[1] ?? 0))
);
const missing = Array.from(
  { length: expected },
  (_, i) => `${i + 1}/${expected}`
).filter((part) => !runs.some((run) => run.part === part));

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
  `${(Math.max(0, ...runs.map((run) => run.seconds)) / 60).toFixed(1)} minutes`,
].filter(Boolean);
const gaps = missing.length
  ? `Part ${missing.join(', ')} has no results, so some scenes weren’t played. Its job says why.`
  : '';

// ---- The table

const title = ({ scene, moment }) =>
  [scene, moment].filter(Boolean).join(' › ');
/** A text in a cell of a table, as it is. */
const cell = (text) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('|', '&#124;')
    .replaceAll('`', '&#96;')
    .replaceAll('*', '&#42;')
    .replaceAll('_', '&#95;');
const shorten = (text) => (text.length > 160 ? `${text.slice(0, 160)}…` : text);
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

// ---- The page

const html = (text) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('"', '&quot;');
let room = MOST_PICTURES;
function picture(path, name, file) {
  const bytes = readFileSync(join(path, file));
  if (bytes.length > room)
    return `<figure><figcaption>${name}</figcaption>${html(file)}</figure>`;
  room -= bytes.length;
  const address = `data:image/png;base64,${bytes.toString('base64')}`;
  return `<figure><figcaption>${name}</figcaption><img alt="" src="${address}"></figure>`;
}
const sections = found.map(
  ({ path, recipe = [], said, pictures, ...one }, i) => `
<section id="${i + 1}">
<h2>${html(title(one))}</h2>
<pre>${html([...recipe, ...said].join('\n'))}</pre>
<div>${Object.entries(pictures)
    .map(([name, file]) => picture(path, name, file))
    .join('')}</div>
</section>`
);
writeFileSync(
  page,
  `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${html(headline)}</title>
<style>
:root { color-scheme: light dark; font: 15px/1.5 system-ui, sans-serif; }
body { margin: 32px; }
h1, h2 { line-height: 1.3; text-wrap: balance; }
h1 { font-size: 24px; }
h2 { font-size: 17px; }
section { border-top: 1px solid #8886; margin-top: 32px; padding-top: 8px; }
pre { font-size: 12px; overflow-x: auto; }
section > div { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); }
figure { margin: 0; }
img { border: 1px solid #8886; box-sizing: border-box; cursor: zoom-in; height: auto; max-width: 100%; }
img.large { background: Canvas; cursor: zoom-out; left: 0; max-width: none; position: absolute; }
</style>
<script>
addEventListener('click', ({ target }) => {
  if (target.matches('img')) target.classList.toggle('large');
});
</script>
<h1>${html(headline)}</h1>
<p>${html(gaps)}</p>
<p>${html(numbers.join(', '))}.</p>
<ul>${list.map((line) => `<li>${html(line.slice(2))}</li>`).join('')}</ul>
<ol>${found.map((one, i) => `<li><a href="#${i + 1}">${html(title(one))}</a></li>`).join('')}</ol>
${sections.join('\n')}
</html>
`
);
process.exitCode =
  !runs.length || missing.length || sum('different') || sum('failed') ? 1 : 0;
