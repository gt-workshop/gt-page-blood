// What the reports of ./together.mjs and ./native/together.mjs have in common: they put the results of several runs, such
// as the parts that GitHub's machines play side by side, into a table in Markdown and a page with pictures.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** How many bytes of pictures a page has at most. All of them stay in the files of their run. */
const MOST_PICTURES = 60_000_000;

/** The runs in a folder, each with the `path` of its own one, and the parts of a run that didn't get to their end. */
export function readRuns(folder) {
  const runs = readdirSync(folder)
    .map((name) => join(folder, name))
    .filter((path) => existsSync(join(path, 'results.json')))
    .map((path) => ({
      path,
      ...JSON.parse(readFileSync(join(path, 'results.json'), 'utf8')),
    }));
  const expected = Math.max(
    0,
    ...runs.map(({ part }) => Number(part?.split('/')[1] ?? 0))
  );
  const missing = Array.from(
    { length: expected },
    (_, i) => `${i + 1}/${expected}`
  ).filter((part) => !runs.some((run) => run.part === part));
  const gaps = missing.length
    ? `Part ${missing.join(', ')} has no results, so some scenes weren’t played. Its job says why.`
    : '';
  return { runs, gaps };
}

/** How long the longest of several runs took. */
export const longest = (runs) =>
  `${(Math.max(0, ...runs.map(({ seconds }) => seconds)) / 60).toFixed(1)} minutes`;

/** A text in a cell of a table, as it is. */
export const cell = (text) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('|', '&#124;')
    .replaceAll('`', '&#96;')
    .replaceAll('*', '&#42;')
    .replaceAll('_', '&#95;');
export const shorten = (text) =>
  text.length > 160 ? `${text.slice(0, 160)}…` : text;
export const html = (text) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('"', '&quot;');

/**
 * Writes the page. `top` is HTML for its beginning. Each of the `sections` has a `title`, `lines` of text, and `pictures`:
 * for each name a function that gives a PNG, which is only called while there's room.
 */
export function writePage(path, { headline, top, sections }) {
  let room = MOST_PICTURES;
  function figure([name, read]) {
    const bytes = room > 0 ? read() : undefined;
    if (!bytes || bytes.length > room) {
      room = 0;
      return '';
    }
    room -= bytes.length;
    const address = `data:image/png;base64,${bytes.toString('base64')}`;
    return `<figure><figcaption>${html(name)}</figcaption><img alt="" src="${address}"></figure>`;
  }
  const shown = sections.map(
    ({ title, lines, pictures = {} }, i) => `
<section id="${i + 1}">
<h2>${html(title)}</h2>
<pre>${html(lines.join('\n'))}</pre>
<div>${Object.entries(pictures).map(figure).join('')}</div>
</section>`
  );
  writeFileSync(
    path,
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
table { border-collapse: collapse; }
th, td { border-bottom: 1px solid #8884; padding: 3px 16px 3px 0; text-align: start; vertical-align: top; }
td.number { font-variant-numeric: tabular-nums; text-align: end; }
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
${top}
<ol>${sections.map(({ title }, i) => `<li><a href="#${i + 1}">${html(title)}</a></li>`).join('')}</ol>
${shown.join('\n')}
</html>
`
  );
}
