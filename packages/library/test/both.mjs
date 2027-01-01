// Asks the same questions to Blood as fast JavaScript and as a native program, where a text has other offsets. The
// program answers all of them in one run.
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import '../../../tools/bloodjs/test/words.mjs';
import { buildFast, root, workspace } from './program.mjs';

/** Builds a program, unless it was built before. */
const kept = join(root, 'tools/bloodjs/kept.mjs');

const main = `
pub fn main() fails { std.sys.IoError, std.Malformed, json.Bad } {
    provide { std.sys.Host } {
        let questions = json.decode<Vec<Vec<str>>>(std.sys.Fs.read_text(std.os.args()[0])?)?
        std.sys.Stdio.write_out(json.encode([demo.answer(q) for q in questions]))?
    }
}
`;

/** JavaScript can cut a text in the middle of a character. A native text ends before that one. */
const whole = (answer) =>
  JSON.parse(JSON.stringify(answer).replace(/\\ud[89ab]..(?=")/g, ''));

/**
 * Blood with a function `answer(question: Vec<str>) -> str`, and the packages that it uses. Gives a function that asks it
 * a question and compares the answer, which is JSON, and one that asks the native program all of them again. With `read`,
 * it compares what that makes of an answer.
 */
export async function both(source, uses) {
  const dir = workspace(source, uses, main);
  const options = {
    ...{ cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28 },
    // They take seconds, or minutes when the machine has much else to do. This is for one that is stuck.
    timeout: 1_200_000,
  };
  const native = promisify(execFile)(
    process.execPath,
    [kept, 'blood', 'build', 'native.main', '-o', 'program'],
    options
  );
  const fast = await import(
    pathToFileURL(join(buildFast(dir), 'demo.js')).href
  );

  const asked = [];
  function ask(question, answer, where, natively = true, read = (a) => a) {
    const expected = JSON.parse(JSON.stringify(answer ?? null));
    if (natively)
      asked.push({ question, expected: whole(expected), where, read });
    assert.deepEqual(read(JSON.parse(fast.answer(question))), expected, where);
  }
  async function askNatively() {
    await native;
    const questions = asked.map(({ question }) => question);
    writeFileSync(join(dir, 'questions.json'), JSON.stringify(questions));
    const answers = JSON.parse(
      execFileSync('./program', ['questions.json'], options)
    );
    assert.equal(answers.length, asked.length);
    for (const [i, { expected, where, read }] of asked.entries())
      assert.deepEqual(
        read(JSON.parse(answers[i])),
        expected,
        `native, ${where}`
      );
  }
  return [ask, askNatively];
}
