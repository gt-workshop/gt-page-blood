// Takes the types out of TypeScript beside Sucrase, which the original uses: of the app's files, of some that are
// installed, and of random changes to pieces of them. SEED=.. repeats a run, and TIMES=10 makes it ten times longer.
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { native } from '../../../tools/bloodjs/test/native.mjs';
import { builds } from './ours.mjs';
import { Chance, seed } from './random.mjs';

const more = Number(process.env.TIMES ?? 1);
const root = fileURLToPath(new URL('../../..', import.meta.url));
const app = new URL('../../../apps/page/package.json', import.meta.url);
const { transform } = createRequire(app)('sucrase');

const MISTAKE = '\u{1}Error.Wrong';
function theirs(source) {
  try {
    return transform(source, {
      transforms: ['typescript'],
      disableESTransforms: true,
      production: true,
    }).code;
  } catch {
    return MISTAKE;
  }
}
function ours({ types }, source) {
  try {
    return types.strip(source);
  } catch (error) {
    if (error.type !== 'script.types.Error') throw error;
    return `\u{1}Error.${error.value}`;
  }
}

const chance = new Chance();
const own = globSync(['apps/*/{src,tests}/**/*.ts', 'packages/**/*.{ts,mts}'], {
  cwd: root,
  exclude: ['**/node_modules/**'],
});
const installed = globSync('node_modules/.pnpm/**/*.{ts,mts,cts}', {
  cwd: root,
}).filter(() => chance.is(0.05 * more));
const files = new Map(
  [...own, ...installed].map((path) => [
    readFileSync(`${root}${path}`, 'utf8'),
    path,
  ])
);

test(`${files.size} files`, () => {
  for (const [source, path] of files)
    assert.equal(ours(builds.fast, source), theirs(source), path);
});

const TOKEN =
  /\/\*[^]*?\*\/|\/\/[^\n]*|`(?:[^`\\]|\\[^])*`|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|[\p{L}$_][\p{L}\p{N}$_]*|\d[\w.]*|\s+|=>|\.\.\.|\?\.|\?\?=?|[-+*/%&|^<>=!]=?=?|[^]/gu;
const PIECES = [
  ...'abstract as async accessor assert asserts await break case catch class const constructor continue'.split(
    ' '
  ),
  ...'declare default delete do else enum export extends false finally for from function get global if'.split(
    ' '
  ),
  ...'implements import in infer instanceof interface is keyof let module namespace new null of out'.split(
    ' '
  ),
  ...'override package private protected public readonly return satisfies set static super switch this'.split(
    ' '
  ),
  ...'throw true try type typeof unique using var void while with yield a b T string number unknown any'.split(
    ' '
  ),
  ...'{ } ( ) [ ] < > , ; : ? ! = => . ... ?. ?? ?: | & + - * / ** ~ # @ ` ${ }` ++ += == === >= >> >>>'.split(
    ' '
  ),
  ...'&&= ??= "a" 1 1n 0x1f /a/g // /* */ <T> <T, (a: T) => : a is T { a: T } <const T>'.split(
    ' '
  ),
  '\n',
];
/** Statements of the files, each as a list of its tokens. */
const statements = [...files.keys()]
  .flatMap((source) =>
    source
      .split(/\n(?=\S)(?![)}\]])/)
      .filter((part) => part.length < 1500 && !/^(\s*$|\/\/|\/\*)/.test(part))
      .slice(0, 60)
  )
  .map((part) => part.match(TOKEN));

function randomProgram() {
  const out = [];
  for (let i = 0; i <= chance.below(3); i++)
    out.push(
      ...chance.pick(statements),
      chance.pick(['\n', ';\n', ' ', '\n\n'])
    );
  const changes = chance.is(0.2) ? 0 : 1 + chance.below(chance.pick([1, 2, 5]));
  for (let i = 0; i < changes; i++) {
    const at = chance.below(out.length + 1);
    const other = chance.below(out.length + 1);
    const piece = () => ` ${chance.pick(PIECES)} `;
    const ways = [
      () => out.splice(at, 1 + chance.below(3)),
      () => out.splice(at, chance.below(2), chance.pick(PIECES)),
      () => out.splice(at, 0, piece(), piece()),
      () => ([out[at], out[other]] = [out[other] ?? '', out[at] ?? '']),
      () => out.splice(at, 0, ...out.slice(at, at + 1 + chance.below(8))),
      () => out.splice(at, 0, ...chance.pick(statements).slice(0, 12)),
    ];
    chance.pick(ways)();
  }
  return out.join('').slice(0, 4000);
}

test('random programs', () => {
  for (let i = 0; i < 20_000 * more; i++) {
    const source = randomProgram();
    const where = `SEED=${seed}: ${JSON.stringify(source)}`;
    assert.equal(ours(builds.fast, source), theirs(source), where);
  }
});

test('files and random programs in native code', () => {
  const code = `
pub fn answer(question: str) -> str {
    script.types.strip(question) catch { e => "\\u{1}$e" }
}`;
  const asked = [...files.keys()].filter(() => chance.is(0.3));
  for (let i = 0; i < 2000 * more; i++) asked.push(randomProgram());
  const whole = asked.filter((source) => source.isWellFormed());
  const answers = native(code, ['chars', 'script'])(whole);
  for (const [i, source] of whole.entries())
    assert.equal(answers[i], theirs(source), `SEED=${seed}: ${source}`);
});

test('programs that nest without an end, or can be read in too many ways', () => {
  for (const build of Object.values(builds))
    assert.equal(ours(build, '('.repeat(20_000)), '\u{1}Error.Wrong');
  // Each level can be a call or a comparison, so the ways double with each.
  assert.equal(ours(builds.fast, 'a<b>('.repeat(40)), '\u{1}Error.Slow');
});
