// Builds a small program natively. Tests ask it many questions in one run and compare the answers with the browser's.
import { execFileSync } from 'node:child_process';
import {
  closeSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath } from 'node:url';

const packages = fileURLToPath(new URL('../../../packages', import.meta.url));
// Stands between two texts, and is never in one, because it isn't a character.
const BETWEEN = '\u{10ffff}';
const main = `namespace demo
pub fn main() -> () needs { std.sys.Stdio, std.sys.Clock } fails { std.sys.IoError, std.Malformed } {
    let questions = std.sys.Stdio.read_all_bytes(std.u64.MAX)?.to_str()?
    let out = std.bytes.Bytes.new()
    for question in questions.split("\\u{10ffff}") {
        out.push_str(answer(question))
        out.push_str("\\u{10ffff}")
    }
    std.sys.Stdio.write_out(out)?
}
`;

/**
 * Takes Blood with a function `answer(question: str) -> str`, and the names of our packages that it uses. Gives a
 * function from a list of questions to the answers. `answer` may need `std.sys.Clock`.
 */
export function native(source, uses = []) {
  const cwd = mkdtempSync(join(tmpdir(), 'native-'));
  after(() => rmSync(cwd, { recursive: true }));
  const folder = (name) => name.replaceAll('.', '/');
  for (const name of uses)
    cpSync(join(packages, folder(name)), join(cwd, folder(name)), {
      recursive: true,
    });
  const members = ['demo', ...uses].map((name) => `"${folder(name)}"`);
  const deps = uses.map((name) => `Dep { name: "${name}" }`);
  mkdirSync(join(cwd, 'demo'));
  for (const [name, text] of Object.entries({
    'workspace.blood': `Workspace { members: [${members.join(', ')}] }\n`,
    'demo/package.blood': `Package { name: "demo", caps: [.Fs, .Stdio, .Env, .Clock], deps: [${deps.join(', ')}] }\n`,
    'demo/demo.blood': `namespace demo\n${source}`,
    'demo/main.blood': main,
  }))
    writeFileSync(join(cwd, name), text);
  execFileSync('blood', ['build', 'demo.main', '-o', 'demo.out'], {
    cwd,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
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
