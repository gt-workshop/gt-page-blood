// Each function in C takes and gives what Blood says about it, on every system. No compiler compares the two, so a mistake only
// shows by what it breaks, and only on the system that has it.
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('..', import.meta.url));
const read = (path) =>
  readFileSync(`${cwd}${path}`, 'utf8').replace(/\/\*[^]*?\*\/|\/\/.*/g, '');
const split = (list) =>
  list
    .split(',')
    .map((one) => one.trim())
    .filter((one) => one && one !== 'void');

/** What the values of Blood are in C. */
const KINDS = {
  bool: 'bool',
  f32: 'float',
  f64: 'double',
  i32: 'int32_t',
  i64: 'int64_t',
  u32: 'uint32_t',
  u64: 'uint64_t',
  u8: 'uint8_t',
};
/** What C gets for an argument. Of a list, it gets where that is and how long. */
function kindsOf(argument) {
  const [, out, list, one] =
    /^(mut )?\w+: (?:\[(\w+)\]|(\w+))$/.exec(argument) ?? [];
  if (list)
    return [`${out ? '' : 'const '}${KINDS[list] ?? list} *`, 'uint64_t'];
  return [`${KINDS[one] ?? one}${out ? ' *' : ''}`];
}
/** One name for each kind that C has several for. */
function plain(kind, enums) {
  const own = kind.replace(/\b(?:extern|inline|static|__unused)\b/g, '').trim();
  if (enums.includes(own)) return 'uint32_t';
  return own
    .replace('size_t', 'uint64_t')
    .replace(/\bint\b/, 'int32_t')
    .replace(/ *\*/, ' *');
}

test('the functions in C are what Blood says about them', () => {
  const said = new Map();
  for (const path of globSync('packages/**/*.blood', { cwd }))
    for (const [, list, gives = 'void', name] of read(path).matchAll(
      /^ +fn \w+\(([^)]*)\)(?: -> (\w+))? = "(\w+)"$/gm
    )) {
      // In Blood the end of a line can stand for a comma.
      const takes = split(list.replaceAll('\n', ',')).flatMap(kindsOf);
      said.set(name, `${takes.join(', ')} -> ${KINDS[gives] ?? gives}`);
    }
  assert.ok(said.size > 100);

  const found = new Set();
  const wrong = [];
  for (const path of globSync('packages/**/*.{c,h,m}', { cwd })) {
    const text = read(path);
    const enums = Array.from(
      text.matchAll(
        /\benum\b[^{;]*\{[^}]*\}\s*(\w+);|\bNS_ENUM\(\w+, (\w+)\)/g
      ),
      ([, name, onMac]) => name ?? onMac
    );
    // What begins a line, so that it isn't a call.
    for (const [, gives, name, list] of text.matchAll(
      /^(\w[\w *]*?)\b(\w+)\(([^)]*)\)\s*[{;]/gm
    )) {
      if (!said.has(name)) continue;
      found.add(name);
      const takes = split(list).map((one) =>
        plain(one.replace(/\w+$/, ''), enums)
      );
      const is = `${takes.join(', ')} -> ${plain(gives, enums)}`;
      if (is !== said.get(name))
        wrong.push(`${path}: ${name}: ${is}, and not ${said.get(name)}`);
    }
  }
  // Blood's own `ui` has the others.
  for (const name of said.keys())
    if (!found.has(name) && !name.startsWith('blood_'))
      wrong.push(`${name} is nowhere`);
  assert.deepEqual(wrong, []);
});
