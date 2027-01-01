// Builds a small program natively. Tests ask it many questions in one run and compare the answers with the browser's.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  closeSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { build } from '../kept.mjs';
import { copyPackages, workspaceOf } from './packages.mjs';

// Stands between two texts, and is never in one, because it isn't a character.
const BETWEEN = '\u{10ffff}';
const mainOf = (ask) => `namespace demo
pub fn main() -> () needs { std.sys.Stdio, std.sys.Clock } fails { std.sys.IoError, std.Malformed } {
    let questions = std.sys.Stdio.read_all_bytes(std.u64.MAX)?.to_str()?
    let out = std.bytes.Bytes.new()
    for question in questions.split("\\u{10ffff}") {
        out.push_str(${ask})
        out.push_str("\\u{10ffff}")
    }
    std.sys.Stdio.write_out(out)?
}
`;

/**
 * Takes Blood with a function `answer(question: str) -> str`, and the names of our packages that it uses. Gives a
 * function from a list of questions to the answers. `answer` may need `std.sys.Clock`, an `extern service` of the source with
 * functions of the system, and those of our packages. `flags` are for the compiler, such as `--release` for a program that is
 * measured.
 */
export function native(source, uses = [], flags = []) {
  const cwd = mkdtempSync(join(tmpdir(), 'native-'));
  after(() => rmSync(cwd, { recursive: true }));
  const { members, deps } = copyPackages(uses, cwd, '[.Scheduler]');
  const [, system] = /^extern service (\w+)/m.exec(source) ?? [];
  const needs = /^fn answer\(.*\bneeds \{(.*?)\}/m.exec(source)?.[1] ?? '';
  const services = needs.match(/\b(?!std\.)\w+(\.\w+)+/g) ?? [];
  if (system) services.push(system);
  const named = [...source.matchAll(/^ *fn .* = ("\w+")$/gm)].map((m) => m[1]);
  const ffi = system ? `, ffi: Ffi { symbols: [${named}] }` : '';
  const ask = 'answer(question)';
  mkdirSync(join(cwd, 'demo'));
  for (const [name, text] of Object.entries({
    'workspace.blood': workspaceOf(['demo', ...members]),
    'demo/package.blood': `Package { name: "demo", caps: [.Fs, .Stdio, .Env, .Clock, .Scheduler], deps: [${deps}]${ffi} }\n`,
    'demo/demo.blood': `namespace demo\n${source}`,
    'demo/main.blood': mainOf(
      services.length ? `provide { ${services.join(', ')} } { ${ask} }` : ask
    ),
  }))
    writeFileSync(join(cwd, name), text);
  build('blood', ['build', 'demo.main', ...flags, '-o', 'demo.out'], { cwd });
  return (questions) => {
    // From a file, because on a busy Mac Node can wait forever after writing a lot to a pipe.
    const file = join(cwd, 'questions.txt');
    writeFileSync(file, questions.join(BETWEEN));
    const input = openSync(file);
    try {
      const answers = execFileSync(join(cwd, 'demo.out'), {
        stdio: [input, 'pipe', 'inherit'],
        encoding: 'utf8',
        maxBuffer: 1 << 30,
      });
      return answers.split(BETWEEN).slice(0, -1);
    } finally {
      closeSync(input);
    }
  };
}

// Stand between the parts of a question, for nothing and for an error. Like the one above, they aren't characters.
const [PART, NOTHING, ERROR] = ['\u{10fffe}', '\u{10fffd}', '\u{10fffc}'];
/** How Blood reads each type from a part. */
const READ = {
  str: (part) => `${part}.clone()`,
  bool: (part) => `${part} == "true"`,
  u64: (part) => `std.text.parse_u64(${part}) ?? 0`,
};
/** How it writes them. */
const WRITE = { str: 'x', bool: '"$x"', u64: '"$x"' };
for (const type of Object.keys(READ)) {
  const own = `Option<${type}>`;
  READ[own] = (part) =>
    `if ${part} == "\\u{10fffd}" { ${own}.None } else { .Some(${READ[type](part)}) }`;
  WRITE[own] = `if x is .Some(x) { ${WRITE[type]} } else { "\\u{10fffd}" }`;
}

/**
 * Lets native code say all that the checked build of the same source has said, see `build.mjs`. Gives that build to ask,
 * and `natively`, which adds the test and belongs at the end of a file of tests. It is about the public functions that
 * take texts, whole numbers and truth values, or maybe one, give one of these, and may fail.
 */
export function remembered(source, uses, checked) {
  const asked = [];
  const own = { ...checked };
  const cases = [];
  const functions = /^pub fn (\w+)\((.*)\) -> ([\w<>]+)( fails \{.*?\})? \{/gm;
  for (const [, name, takes, gives, fails] of source.matchAll(functions)) {
    const types = [...takes.matchAll(/: ([\w<>]+)/g)].map(([, type]) => type);
    if (!WRITE[gives] || !types.every((type) => READ[type])) continue;
    const call = `${name}(${types.map((type, i) => READ[type](`q[${i + 1}]`)).join(', ')})`;
    const caught = fails ? ' catch { _ => return "\\u{10fffc}" }' : '';
    cases.push(`"${name}" => { let x = ${call}${caught}; ${WRITE[gives]} }`);
    const key = name.replace(/_(\w)/g, (_, c) => c.toUpperCase());
    own[key] = (...args) => {
      const remember = (answer) =>
        asked.push({
          parts: [name, ...args].map((x) => `${x ?? NOTHING}`),
          answer,
        });
      try {
        const answer = checked[key](...args);
        remember(`${answer ?? NOTHING}`);
        return answer;
      } catch (error) {
        // Native code stops for good where this is a trap.
        if (error.name !== 'BloodTrap') remember(ERROR);
        throw error;
      }
    };
  }
  const natively = () => {
    const ask = native(
      `${source}
pub fn answer(question: str) -> str {
    let q = question.split("\\u{10fffe}")
    match q[0] {
        ${cases.join('\n        ')}
        _ => "no question"
    }
}`,
      uses
    );
    test('native code says the same', (t) => {
      t.diagnostic(`${asked.length} questions`);
      assert.ok(asked.length > 50);
      const answers = ask(asked.map(({ parts }) => parts.join(PART)));
      for (const [i, { parts, answer }] of asked.entries())
        assert.equal(answers[i], answer, JSON.stringify(parts).slice(0, 2000));
    });
  };
  return { checked: own, natively };
}
