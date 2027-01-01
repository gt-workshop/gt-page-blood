// Asks the same questions to Blood as fast JavaScript and as a native program, where a text has other offsets. The
// program answers all of them in one run.
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const main = `namespace native
pub fn main() fails { std.sys.IoError, std.Malformed, json.Bad } {
    provide { std.sys.Host } {
        let questions = json.decode<Vec<Vec<str>>>(std.sys.Fs.read_text(std.os.args()[0])?)?
        std.sys.Stdio.write_out(json.encode([demo.answer(q) for q in questions]))?
    }
}
`;
const all =
  '[.Fs, .Net, .Process, .Env, .Stdio, .Tty, .Clock, .Random, .Scheduler]';

/**
 * Blood with a function `answer(question: Vec<str>) -> str`, and the packages that it uses. Gives a function that asks it
 * a question and compares the answer, which is JSON, and one that asks the native program all of them again.
 */
export async function both(source, uses) {
  const dir = workspace(source, uses);
  const options = { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28 };
  const native = promisify(execFile)(
    'blood',
    ['build', 'native.main', '-o', 'program'],
    options
  );
  const compiler = execFileSync(
    join(root, 'tools/bloodjs/bloodjs'),
    ['--path'],
    options
  ).trim();
  execFileSync(
    compiler,
    ['build', 'demo', '--emit', 'js', '--fast', '-o', 'fast'],
    {
      ...options,
      env: { ...process.env, BLOOD_STD_STORE: join(dirname(compiler), 'std') },
      stdio: ['ignore', 'ignore', 'inherit'],
    }
  );
  const fast = await import(pathToFileURL(join(dir, 'fast/demo.js')).href);

  const asked = [];
  function ask(question, answer, where, natively = true) {
    const expected = JSON.parse(JSON.stringify(answer ?? null));
    if (natively) asked.push({ question, expected, where });
    assert.deepEqual(JSON.parse(fast.answer(question)), expected, where);
  }
  async function askNatively() {
    await native;
    const questions = asked.map(({ question }) => question);
    writeFileSync(join(dir, 'questions.json'), JSON.stringify(questions));
    const answers = JSON.parse(
      execFileSync('./program', ['questions.json'], options)
    );
    assert.equal(answers.length, asked.length);
    for (const [i, { expected, where }] of asked.entries())
      assert.deepEqual(JSON.parse(answers[i]), expected, `native, ${where}`);
  }
  return [ask, askNatively];
}

/** A folder with the packages `demo`, which has the source, and `native`, which is the program. */
function workspace(source, uses) {
  const dir = mkdtempSync(join(tmpdir(), 'library-'));
  after(() => rmSync(dir, { recursive: true }));
  const folder = (name) => name.replaceAll('.', '/');
  for (const name of uses)
    cpSync(join(root, 'packages', folder(name)), join(dir, folder(name)), {
      recursive: true,
    });
  const members = ['demo', 'native', ...uses].map(
    (name) => `"${folder(name)}"`
  );
  const deps = uses.map((name) => `Dep { name: "${name}" }`).join(', ');
  const files = {
    'workspace.blood': `Workspace { members: [${members.join(', ')}] }\n`,
    'demo/package.blood': `Package { name: "demo", deps: [${deps}] }\n`,
    'demo/demo.blood': `namespace demo\n${source}`,
    'native/package.blood': `Package { name: "native", caps: ${all}, deps: [Dep { name: "demo" }, Dep { name: "json" }] }\n`,
    'native/main.blood': main,
  };
  for (const name of ['demo', 'native']) mkdirSync(join(dir, name));
  for (const [name, text] of Object.entries(files))
    writeFileSync(join(dir, name), text);
  return dir;
}
