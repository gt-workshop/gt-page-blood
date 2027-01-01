// One rule on one text, beside the engine of the original. Most of the rules and texts are random.
//
// A rule has 150 milliseconds, and both engines look at the clock after every few thousand steps. Here the time passes with these
// looks, so a rule gets as far on a slow or a busy computer as on any other.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { both } from '../../library/test/both.mjs';
import { original } from '../../script/test/rules.mjs';
import { seed } from './chance.mjs';
import { rule, text } from './programs.mjs';

/**
 * How many milliseconds a look takes. So a rule has 1,000 looks: of 10,000 random ones, those that ended needed 605 at most, and
 * those that went on forever had filled the memory after 369.
 */
const LOOK = 0.15;
const [ask, askNatively] = await both(
  `
/// Time that passes with each look at the clock, as it does for the original.
layer Counted: script.machine.World {
    let looks: std.sync.Atomic<u64> = std.sync.Atomic.new<u64>(0)
    fn now() -> u64 { looks.fetch_add(1, .Relaxed) * ${LOOK * 1e6} }
    fn date() -> f64 { 0.0 }
    fn zone(_date: f64) -> f64 { 0.0 }
    fn chance() -> f64 { 0.5 }
}
/// What a rule marks in a text, such as \`0-3\`, or why it can't.
pub fn answer(question: Vec<str>) -> str {
    match try { provide { Counted } { rules.find(question[0], question[1])? } } {
        .Ok(spans) => json.encode(["\${span.start}-\${span.end}" for span in spans])
        .Err(why) => json.encode("$why")
    }
}`,
  ['json', 'rules', 'script']
);

/** Asks the original, which has to say what the test knows already, and then ours. */
function same(source, text, known) {
  let looks = 0;
  const { matches, trouble } = original(source, text, () => looks++ * LOOK);
  const answer = trouble
    ? `Trouble.${trouble}`
    : matches.map(({ start, end }) => `${start}-${end}`);
  if (known) assert.deepEqual(answer, known, source);
  ask([source, text], answer, `${source}\non ${JSON.stringify(text)}`);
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
  for (let i = 0; i < 1000; i++) {
    const answer = same(rule(), text());
    answers[answer] = (answers[answer] ?? 0) + 1;
  }
  console.log(JSON.stringify(answers));
});

test('the native program says the same', askNatively);
