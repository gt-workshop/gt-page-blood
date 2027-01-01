// Builds a small program natively. Tests ask it many questions in one run and compare the answers with the browser's.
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
import { after } from 'node:test';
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
 * function from a list of questions to the answers. `answer` may need `std.sys.Clock`, and an `extern service` of the source
 * with functions of the system. `flags` are for the compiler, such as `--release` for a program that is measured.
 */
export function native(source, uses = [], flags = []) {
  const cwd = mkdtempSync(join(tmpdir(), 'native-'));
  after(() => rmSync(cwd, { recursive: true }));
  const { members, deps } = copyPackages(uses, cwd, '[.Scheduler]');
  const [, system] = /^extern service (\w+)/m.exec(source) ?? [];
  const named = [...source.matchAll(/^ *fn .* = ("\w+")$/gm)].map((m) => m[1]);
  const ffi = system ? `, ffi: Ffi { symbols: [${named}] }` : '';
  const ask = 'answer(question)';
  mkdirSync(join(cwd, 'demo'));
  for (const [name, text] of Object.entries({
    'workspace.blood': workspaceOf(['demo', ...members]),
    'demo/package.blood': `Package { name: "demo", caps: [.Fs, .Stdio, .Env, .Clock, .Scheduler], deps: [${deps}]${ffi} }\n`,
    'demo/demo.blood': `namespace demo\n${source}`,
    'demo/main.blood': mainOf(
      system ? `provide { ${system} } { ${ask} }` : ask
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
