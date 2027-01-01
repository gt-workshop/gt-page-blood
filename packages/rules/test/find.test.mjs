// One rule on one text, beside the engine of the original. Each run has other rules and texts.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { both } from '../../library/test/both.mjs';
import { seed } from './chance.mjs';
import { computed, original } from './original.mjs';
import { rule, text } from './programs.mjs';

const [ask, askNatively] = await both(
  `
/// A clock that only goes on while a rule computes, however busy the computer is.
layer Steady: script.machine.World {
    let looks: std.sync.Mutex<u64> = std.sync.Mutex.new(0)
    fn now() -> u64 { looks.with { mut n => { n += 1; computed(n) } } }
    fn date() -> f64 { 0.0 }
    fn zone(_date: f64) -> f64 { 0.0 }
    fn chance() -> f64 { 0.5 }
}
/// Natively this is how often the machine looked at the clock, which it does after every few thousand steps.
/// js: globalThis.computed()
fn computed(looks: u64) -> u64 { looks * 300_000 }
/// What a rule marks in a text, such as \`0-3\`, or why it can't.
pub fn answer(question: Vec<str>) -> str {
    match try { provide { Steady } { rules.find(question[0], question[1])? } } {
        .Ok(spans) => json.encode(["\${span.start}-\${span.end}" for span in spans])
        .Err(why) => json.encode("$why")
    }
}`,
  ['json', 'rules', 'script']
);
globalThis.computed = () => Math.round(computed() * 1e6);

// For now our interpreter needs rules without types, and its native program doesn't know `\p{..}`.
const app = new URL('../../../apps/page/package.json', import.meta.url);
const { transform } = createRequire(app)('sucrase');
const options = { transforms: ['typescript'], disableESTransforms: true };
function plain(source) {
  try {
    return transform(source, { ...options, production: true }).code;
  } catch {
    return source;
  }
}

/** One that goes on forever may run out of memory or of time, whichever comes first. */
const ended = (answer) =>
  answer === 'Trouble.Failed' ? 'Trouble.Limit' : answer;
/** Asks the original, which has to say what the test knows already, and then ours. */
function same(source, text, known) {
  const start = computed();
  const { matches, trouble } = original(source, text);
  const isLong = computed() - start > 100;
  const answer = trouble
    ? `Trouble.${trouble}`
    : matches.map(({ start, end }) => `${start}-${end}`);
  if (known) assert.deepEqual(answer, known, source);
  const where = `${source}\non ${JSON.stringify(text)}`;
  const read = isLong ? ended : (said) => said;
  const natively = !source.includes('\\p{');
  ask([plain(source), text], read(answer), where, natively, read);
  return trouble ?? 'Found';
}

test('TypeScript generators and arrays use the original UTF-16 offsets', () => {
  const text = '😀\0However,\nhowever?';
  same(
    `
    function* detect(text: string) {
      for (const m of text.matchAll(/however/gi))
        yield { start: m.index!, end: m.index! + m[0].length };
    }
  `,
    text,
    ['3-10', '12-19']
  );
  same('const detect = (t: string) => [{start:0, end:t.indexOf("H")}]', text, [
    '0-3',
  ]);
});

test('a rule has no browser, Node, user callbacks or state from other runs', () => {
  const source = `
    function detect(text) {
      if (globalThis.last || ["fetch", "postMessage", "WebSocket", "document",
        "window", "indexedDB", "localStorage", "process", "require", "emit"]
        .some(key => key in globalThis)) throw Error("unexpected access")
      globalThis.last = text
      return []
    }
  `;
  for (const text of ['first document', 'second document'])
    same(source, text, []);
});

test('a bad span rejects the entire rule, including partial findings', () => {
  const text = 'a😀\nb';
  for (const span of [
    '-1,1',
    '0,0',
    '4,3',
    '1,6',
    '1,2',
    '2,3',
    '1,5',
    '0,1.2',
    '0,Infinity',
    '0,"1"',
    '0,{valueOf(){return 1}}',
  ])
    same(
      `function* detect(){
      yield { start: 0, end: 1 }
      const [start,end] = [${span}]
      yield {start, end}
    }`,
      text,
      'Trouble.Range'
    );
});

test('exceptions and diagnostics never copy document data out of the VM', () => {
  const text = 'private words';
  for (const source of [
    'function detect(t) {throw new Error(t)}',
    'function detect(t) {throw {get message(){while(true){}}, stack:t}}',
    'function detect(t) {return Promise.resolve([])}',
    'function detect(t) {return null}',
  ])
    same(source, text, 'Trouble.Failed');
  for (const source of ['function* detect(', 'const misspelled = () => []'])
    same(source, text, 'Trouble.Syntax');
});

test('bounds source, input, matches, memory and execution, then runs another rule', () => {
  const text = 'test';
  const source = 'function detect(){return []}';
  same('x'.repeat(16_385), text, 'Trouble.Input');
  same(source, 'x'.repeat(1_000_001), 'Trouble.Input');
  same(
    'function* detect(){while(true) yield {start:0,end:1}}',
    text,
    'Trouble.Limit'
  );
  same(
    'function detect(){new ArrayBuffer(64*1024*1024);return []}',
    text,
    'Trouble.Failed'
  );
  same(
    'function* detect(){yield {get start(){while(true){}}}}',
    text,
    'Trouble.Limit'
  );
  same(source, text, []);
});

test(`any rule says what it says in the original (seed ${seed})`, () => {
  const answers = {};
  const end = performance.now() + 10_000;
  for (let i = 0; i < 2000 && performance.now() < end; i++) {
    const answer = same(rule(), text());
    answers[answer] = (answers[answer] ?? 0) + 1;
  }
  const rules = Object.values(answers).reduce((a, b) => a + b);
  console.log(`${rules} rules: ${JSON.stringify(answers)}`);
  assert.ok(rules > 100, `only ${rules} rules`);
});

test('the native program says the same', askNatively);
