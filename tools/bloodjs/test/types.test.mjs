// The declarations a build writes: they say all that the Blood code knows.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from './build.mjs';

const { types } = await build(`
/// The words a text can start with.
pub const STARTS: [str; 2] = ["a", "the"]
pub const LIMITS: Limits = Limits { most: 12, strict: true }
/// js: options
pub struct Limits { most: u64, strict: bool }

/// Where a word is.
@derive(Copy)
pub struct Range { start: u64, end: u64 }
/// Something to say about [[Range]] and its \`first_word\`.
pub enum Finding { Nothing, Word { range: Range, note: Option<str> = .None }, Many(Vec<Range>) }

/// What a caller may set.
/// js: options
pub struct Options {
    /// How many.
    most: Option<u64> = .None
    names: Vec<str> = []
    /// args: found, index
    pick: js.Fn<fn(Range, u64) -> bool>
    /// ts: 10
    size: u64 = 10
}
/// ts: AbortSignal
@derive(Copy) pub struct Signal { priv raw: u32 }

/// Looks for words.
pub fn find(text: str, options: Options, signal: Option<Signal>) -> Finding { .Nothing }
pub fn pairs(m: Map<str, u64>, xs: [f64]) -> Vec<(str, bool)> { [] }
pub fn words_in(text: str, all: |str| -> Vec<Range>) -> u64 { all(text).len() }
pub fn later() -> str needs { std.tasks.Tasks } { js.yield_now(); "late" }
pub fn risky(n: u64) -> u64 fails { Bad } { fail Bad { n } }
pub struct Bad { n: u64 }
pub struct Reader { color: js.Fn<fn(str) -> Option<str>>, note: Option<js.Fn<fn() -> Option<str>>> }
/// A function that is always there, although it may give nothing.
pub fn paint(text: str, color: |str| -> Option<str>) -> str { color(text) ?? "" }
pub fn listen(text: str, heard: Option<js.Fn<fn(str) -> Option<str>>>) {}
priv fn hidden() {}
`);
const says = (text) => assert.ok(types.includes(text), `${text}\n\n${types}`);

test('a constant has the most exact type', () => {
  says(
    '/** The words a text can start with. */\nexport const STARTS: readonly ["a", "the"];'
  );
  says('export const LIMITS: Limits;');
});

test('structs and enums are what JavaScript sees', () => {
  // Nothing can change a value that is copied.
  says(
    'export type Range = {\n  readonly start: number;\n  readonly end: number;\n};'
  );
  says(
    'export type Finding = "Nothing" | { $: "Word"; range: Range; note?: string } | { $: "Many"; _0: Range[] };'
  );
  says('/** Something to say about `Range` and its `firstWord`. */');
});

test('options are set one by one, and lists in them are only read', () => {
  says('  /** How many. */\n  most?: number;\n  names: readonly string[];\n');
  says('  pick(found: Range, index: number): boolean;\n  size: 10;\n');
});

test('functions say what they take, give and throw', () => {
  says('find(text: string, options: Options, signal?: AbortSignal): Finding;');
  says(
    'pairs(m: $.BloodMap<string, number>, xs: readonly number[]): [string, boolean][];'
  );
  // Only a list can be one that is only read, and not a function that gives one.
  says('wordsIn(text: string, all: (a: string) => Range[]): number;');
  says('later(): Promise<string>;');
  says(
    '/** Throws a `BloodError` of type `demo.Bad`. */\nexport function risky(n: number): number;'
  );
  assert.doesNotMatch(types, /hidden|raw/);
});

test('a function that may give nothing is there itself', () => {
  says(
    'paint(text: string, color: (a: string) => string | undefined): string;'
  );
  says(
    'listen(text: string, heard?: (a: string) => string | undefined): void;'
  );
  says('  color(a: string): string | undefined;\n');
  says('  note?: (() => string | undefined) | undefined;\n');
});
