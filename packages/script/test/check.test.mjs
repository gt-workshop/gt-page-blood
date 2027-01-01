// Compares the parser with acorn, and `check` with what the original makes of acorn's answers: on every JSX file that is
// installed, and on random programs and random changes to both. SEED=.. repeats a run, and TIMES=10 makes it ten times longer.
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { native } from '../../../tools/bloodjs/test/native.mjs';
import * as original from './original.mjs';
import { builds, check } from './ours.mjs';
import { change, Programs } from './programs.mjs';
import { Chance, seed } from './random.mjs';
import * as trees from './trees.mjs';

const more = Number(process.env.TIMES ?? 1);
const root = fileURLToPath(new URL('../../..', import.meta.url));
const paths = globSync(
  ['apps/**/*.{jsx,tsx}', 'node_modules/.pnpm/**/*.{jsx,tsx}'],
  { cwd: root }
);
const files = new Map(
  paths.map((path) => [
    original.withoutTypes(readFileSync(`${root}${path}`, 'utf8')),
    path,
  ])
);

/** Places in the checked build and in native code count UTF-8, as bytes do. */
const utf16 = (source, at) =>
  Buffer.from(source).subarray(0, at).toString().length;

/** A mistake in the words that both can agree on. */
function plain(source, answer) {
  if (!answer?.message) return answer;
  let { message, at } = answer;
  // A fragment has no name.
  message = message.replace('<undefined>', '<>');
  // acorn-jsx stops in the middle of a character above U+FFFF. We point to its start.
  const starts = (at) => (source.codePointAt(at - 1) > 0xffff ? at - 1 : at);
  if (message.startsWith('Unexpected character')) {
    at = starts(at);
    if (source.codePointAt(at) > 0xffff) message = 'Unexpected character';
  }
  const plain = { ...answer, message, at };
  if ('read' in answer) plain.read = starts(answer.read);
  return plain;
}

const DIALECTS = {
  script: { parser: original.parsers.plain, sourceType: 'script' },
  module: { parser: original.parsers.plain, sourceType: 'module' },
  elements: { parser: original.parsers.jsx, sourceType: 'module' },
};
const PLAIN = { isStrict: false, rules: 'Standard', inside: 'Nothing' };
/** What both parsers make of a program. */
function parse({ syntax }, source, name) {
  const { parser, sourceType } = DIALECTS[name];
  let [theirs, mine] = [];
  try {
    theirs = trees.acorns(
      parser.parse(source, {
        ecmaVersion: 2024,
        sourceType,
        preserveParens: true,
      })
    );
  } catch (error) {
    if (error.pos === undefined) throw error;
    // Every open comment could be closed, so we say that the whole text was read.
    const read = error.message.startsWith('Unterminated comment')
      ? source.length
      : Math.min(error.raisedAt, source.length);
    theirs = {
      message: error.message.replace(/ \(\d+:\d+\)$/, ''),
      at: error.pos,
      read,
    };
  }
  const p = syntax.Parser_new(source, {
    ...PLAIN,
    isModule: sourceType === 'module',
    hasElements: name === 'elements',
  });
  try {
    const top = syntax.Parser_program(p);
    mine = trees.ours(p.tree, top);
  } catch (error) {
    if (error.type !== 'script.syntax.Error') throw error;
    mine = { ...error.value, read: Math.min(error.value.read, source.length) };
  }
  return [plain(source, mine), plain(source, theirs)];
}

test(`every node of ${files.size} files with JSX`, () => {
  for (const [source, path] of files)
    assert.deepEqual(...parse(builds.fast, source, 'elements'), path);
});

/** Short pieces of the files: values, and whole lines of `import` and `export`. */
function pieces() {
  const values = new Set();
  const links = new Set();
  for (const source of files.keys()) {
    const program = original.parsers.jsx.parse(source, {
      ecmaVersion: 2024,
      sourceType: 'module',
    });
    for (const node of program.body)
      if (/^(Im|Ex)port/.test(node.type) && node.end - node.start < 2000)
        links.add(source.slice(node.start, node.end));
    const visit = (node) => {
      if (
        /^(JSXElement|JSXExpressionContainer)$/.test(node.type) &&
        node.end - node.start < 600
      )
        values.add(
          source.slice(
            ...(node.type === 'JSXElement'
              ? [node.start, node.end]
              : [node.start + 1, node.end - 1])
          )
        );
      for (const value of Object.values(node))
        for (const child of Array.isArray(value) ? value : [value])
          if (child?.type) visit(child);
    };
    visit(program);
  }
  return [[...values], [...links]];
}
const [values, links] = pieces();

test(`${values.length} expressions and ${links.length} imports and exports of the files`, () => {
  for (const source of values)
    assert.deepEqual(
      check(builds.fast, source, 'Expression'),
      original.check(source, 'Expression')
    );
  for (const source of links)
    assert.deepEqual(
      check(builds.fast, source, 'Module'),
      original.check(source, 'Module')
    );
});

const GOALS = ['Expression', 'Spread', 'Module'];
function randomText(chance, goal) {
  const programs = new Programs(chance, {
    elements: goal in DIALECTS ? goal === 'elements' : true,
    module: goal !== 'script',
  });
  const depth = 1 + chance.below(4);
  const isValue = goal === 'Expression' || goal === 'Spread';
  const generated = () =>
    isValue ? programs.value(depth) : programs.program(depth);
  let source = chance.is(0.5)
    ? generated()
    : chance.pick(isValue ? values : links);
  if (goal === 'Spread' && chance.is(0.8)) source = `...${source}`;
  return change(source, chance, chance.is(0.4) ? 0 : chance.below(4));
}
/** What the lines before an import or export bring with them. */
function namesBefore(chance, source) {
  const isLink = /^(import|export)\b/.test(source);
  return isLink && chance.is(0.4)
    ? ['a', 'b', 'React'].slice(chance.below(3))
    : [];
}
function compareRandom(build, count, place) {
  const chance = new Chance();
  for (let i = 0; i < count; i++) {
    const goal = chance.pick([...GOALS, ...Object.keys(DIALECTS)]);
    const source = randomText(chance, goal);
    if (source.length > 4000 || (place && !source.isWellFormed())) continue;
    const where = `SEED=${seed}, ${goal}: ${JSON.stringify(source)}`;
    if (goal in DIALECTS) {
      // Trees of the checked build have other places, and the same code made them.
      if (!place) assert.deepEqual(...parse(build, source, goal), where);
      continue;
    }
    const names = goal === 'Module' ? namesBefore(chance, source) : [];
    const mine = check(build, source, goal, names);
    if (place && mine.message) mine.at = place(source, mine.at);
    assert.deepEqual(
      plain(source, mine),
      plain(source, original.check(source, goal, names)),
      where
    );
  }
}
test('random texts, fast', () => compareRandom(builds.fast, 60_000 * more));
test('random texts, checked', () =>
  compareRandom(builds.checked, 3000 * more, utf16));

test('files, their pieces and random texts in native code', () => {
  const code = `
/// A question has a goal, the names that a module knows already, and the text.
pub fn answer(question: str) -> str {
    let q = question.splitn("\\u{1}", 3)
    let goal: script.Goal = match q[0] {
        "Expression" => .Expression
        "Spread" => .Spread
        _ => .Module { names: if q[1].is_empty() { [] } else { q[1].split(",") } }
    }
    let is_blank = q[0] != "Module" && script.is_blank(q[2])
    let o = json.object()
    match try script.check(q[2], goal) {
        .Err(e) if !is_blank || q[0] != "Spread" => {
            o.put("message", json.text(e.message))
            o.put("at", json.number(e.at.to_f64()))
            o.put("kind", json.text("\${e.kind}".split(".")[1]))
        }
        .Ok(found) if !is_blank => {
            if found.value is .Some(value) { o.put("value", told(value)) }
            if q[0] == "Module" { o.put("imports", json.list([json.text(name) for name in found.imports])) }
        }
        _ => o.put("isBlank", json.boolean(true))
    }
    o.done().write()
}
priv fn told(value: script.Literal) -> json.Value {
    match value {
        .Bool(on) => json.boolean(on)
        .Number(n) => json.number(n)
        .Text(text) => json.text(text)
        .Texts(texts) => json.list([json.text(text) for text in texts])
    }
}`;
  const chance = new Chance(seed + 1);
  const asked = [...files.keys(), ...links].map((source) => ['Module', source]);
  asked.push(...values.map((source) => ['Expression', source]));
  for (let i = 0; i < 6000 * more; i++) {
    const goal = chance.pick(GOALS);
    asked.push([goal, randomText(chance, goal)]);
  }
  const questions = asked
    .filter(([, source]) => source.isWellFormed())
    .map(([goal, source]) => [
      goal,
      goal === 'Module' ? namesBefore(chance, source) : [],
      source,
    ]);
  const answers = native(code, ['json', 'script'])(
    questions.map((question) => question.join('\u{1}'))
  );
  for (const [i, [goal, names, source]] of questions.entries()) {
    const mine = JSON.parse(answers[i]);
    if (mine.message) mine.at = utf16(source, mine.at);
    assert.equal(
      JSON.stringify(plain(source, mine)),
      JSON.stringify(plain(source, original.check(source, goal, names))),
      `SEED=${seed}, ${goal}: ${JSON.stringify(source)}`
    );
  }
});

/** A text that stops at the end of a line isn't over there, unless the parser says that it could be. */
test('random programs cut at the ends of lines', () => {
  const { syntax } = builds.fast;
  const chance = new Chance();
  let cuts = 0;
  for (let i = 0; i < 20_000 * more; i++) {
    const source = randomText(chance, 'Module').replace(/ /g, (space) =>
      chance.pick([space, space, '\n', '\n\n', ' \n', ' // a\n', '/*\n*/'])
    );
    if (source.length > 1000) continue;
    const p = syntax.Parser_new(source, {
      ...PLAIN,
      isModule: true,
      hasElements: true,
    });
    let read = source.length;
    try {
      syntax.Parser_program(p);
    } catch (error) {
      if (error.type !== 'script.syntax.Error') throw error;
      read = error.value.read;
    }
    const breaks = new Set(p.breaks.map(({ at }) => at));
    for (const { index } of source.matchAll(/[\n\r\u2028\u2029]/g)) {
      if (index >= read || breaks.has(index)) continue;
      const cut = source.slice(0, index);
      const { kind, at } = check(builds.fast, cut, 'Module');
      // These words look at what follows, which is less now. At the end of a text, `?.` is `?` and `.` for acorn too.
      if (/^(async|import|let)\b/.test(cut.slice(at))) continue;
      if (cut.endsWith('?.')) continue;
      assert.equal(kind, 'Unfinished', `SEED=${seed}: ${JSON.stringify(cut)}`);
      cuts++;
    }
  }
  assert(cuts > 20_000 * more);
});

test('every character that names can have', () => {
  const { isIdentifierStart, isIdentifierChar } = original.acorn;
  for (const [name, { syntax }] of Object.entries(builds))
    for (let c = 0; c < 0x110000; c++) {
      if (c >= 0xd800 && c < 0xe000) continue;
      const mine = [syntax.startsName(c), syntax.continuesName(c)];
      assert.deepEqual(
        mine,
        [isIdentifierStart(c, true), isIdentifierChar(c, true)],
        `${name}: ${c.toString(16)}`
      );
    }
});
