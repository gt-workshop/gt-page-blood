// Says what `access` tells screen readers about pages that Chrome has shown.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../../../tools/bloodjs/kept.mjs';

export const root = fileURLToPath(new URL('../../..', import.meta.url));
const plain = (text) =>
  text.replaceAll(/\\(.)/g, (_, c) => ({ n: '\n', t: '\t' })[c] ?? c);

/**
 * Gives a function that reads pages in the lines of `access.trial.pages`. For each page, that says what each of its nodes is
 * to a screen reader, by the node's number, and what points at what.
 */
export function reader(program) {
  const dir = mkdtempSync(join(tmpdir(), 'access-'));
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
  let reads = program;
  if (!reads) {
    reads = join(dir, 'trial');
    build(
      process.env.BLOOD ?? 'blood',
      ['build', 'access.trial.main', '--dev', '-o', reads],
      { cwd: root }
    );
  }
  return (pages) => {
    const file = join(dir, 'pages');
    writeFileSync(file, `${pages.join('\n')}\n`);
    execFileSync(reads, ['things', file], { timeout: 600_000 });
    return answers(readFileSync(`${file}.things`, 'utf8'));
  };
}

/** What the words in a line of `access.trial.pages` say about a thing. */
export function thing(words) {
  const [role, from, name, description, value, , keys, address] = words;
  const [level, states] = words.slice(8);
  return {
    role,
    from,
    name: plain(name),
    description: plain(description),
    value: plain(value),
    keys: plain(keys),
    address: plain(address),
    level: +level,
    states: Object.fromEntries(
      states
        .split(' ')
        .filter(Boolean)
        .map((one) => one.split('='))
        .map(([state, how = true]) => [state, how])
    ),
  };
}
function answers(text) {
  const all = [];
  for (const line of text.split('\n')) {
    const [what, ...w] = line.split('\t');
    if (what === 'page') all.push({ things: new Map(), ties: [] });
    if (what === 'tie')
      all.at(-1).ties.push({ from: +w[0], to: +w[1], why: w[2] });
    if (what === 'thing')
      all.at(-1).things.set(+w[0], { ...thing(w.slice(2)), parent: +w[1] });
  }
  return all;
}
