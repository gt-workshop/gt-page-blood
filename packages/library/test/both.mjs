// Asks the same questions to Blood as fast JavaScript and as a native program, where a text has other offsets. The
// program answers all of them in one run.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from '../../../tools/bloodjs/test/build.mjs';

const packages = fileURLToPath(new URL('../..', import.meta.url));
const main = `namespace demo
pub fn main() fails { std.sys.IoError, std.Malformed, json.Bad } {
    provide { std.sys.Host } {
        let questions = json.decode<Vec<Vec<str>>>(std.sys.Fs.read_text(std.os.args()[0])?)?
        std.sys.Stdio.write_out(json.encode([answer(q) for q in questions]))?
    }
}
`;

/**
 * Blood with a function `answer(question: Vec<str>) -> str`, and the packages that it uses. Gives a function that asks it
 * a question and compares the answer, which is JSON, and one that asks the native program all of them again.
 */
export async function both(source, uses) {
  const { fast } = await build(source, uses);
  const asked = [];
  function ask(question, answer, where, native = true) {
    const expected = JSON.parse(JSON.stringify(answer ?? null));
    if (native) asked.push({ question, expected, where });
    assert.deepEqual(JSON.parse(fast.answer(question)), expected, where);
  }
  function askNatively() {
    const answers = JSON.parse(run(source, uses, asked));
    assert.equal(answers.length, asked.length);
    for (const [i, { expected, where }] of asked.entries())
      assert.deepEqual(JSON.parse(answers[i]), expected, `native, ${where}`);
  }
  return [ask, askNatively];
}

function run(source, uses, asked) {
  const dir = mkdtempSync(join(tmpdir(), 'library-'));
  after(() => rmSync(dir, { recursive: true }));
  const folder = (name) => name.replaceAll('.', '/');
  for (const name of uses)
    cpSync(join(packages, folder(name)), join(dir, folder(name)), {
      recursive: true,
    });
  mkdirSync(join(dir, 'demo'));
  const members = ['demo', ...uses].map((name) => `"${folder(name)}"`);
  const deps = uses.map((name) => `Dep { name: "${name}" }`).join(', ');
  const files = {
    'workspace.blood': `Workspace { members: [${members.join(', ')}] }\n`,
    'demo/package.blood': `Package { name: "demo", caps: [.Fs, .Net, .Process, .Env, .Stdio, .Tty, .Clock, .Random], deps: [${deps}] }\n`,
    'demo/demo.blood': `namespace demo\n${source}`,
    'demo/main.blood': main,
    'questions.json': JSON.stringify(asked.map(({ question }) => question)),
  };
  for (const [name, text] of Object.entries(files))
    writeFileSync(join(dir, name), text);
  const options = { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28 };
  execFileSync('blood', ['build', 'demo.main', '-o', 'demo.out'], options);
  return execFileSync('./demo.out', ['questions.json'], options);
}
