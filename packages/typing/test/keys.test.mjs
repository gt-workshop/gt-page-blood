// What `typing` says about a key is what the key does in Chrome on this computer, with everything that can be held down with
// it. Each is pressed twice in the same text: once as somebody would press it, and once for the commands that `typing` has for
// it, which Chrome does by their names. Both times, the text, the selection and the scrolling have to be the same.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { native } from '../../../tools/bloodjs/test/native.mjs';
import { isMac, keyOf, press, run } from './keys.mjs';

const require = createRequire(
  new URL('../../../apps/desktop/package.json', import.meta.url)
);

/** Gives Chrome's names for what a key does here. */
const ask = native(
  `pub fn answer(question: str) -> str {
    let parts = question.split("+")
    let (here, key) = (typing.here(), parts[parts.len() - 1].clone())
    let held = view.Held {
        shift: parts.contains("Shift"), ctrl: parts.contains("Control"), alt: parts.contains("Alt"), meta: parts.contains("Meta")
    }
    // On a Mac, these are keys of the app's menu, and Chrome doesn't get them.
    if !(here is .Mac) && typing.action_of(here, key, held) is .Some(action) { return name_of_action(action) }
    let names: Vec<str> = []
    for command in typing.commands_of(here, key, held) { names.push(name_of(command)) }
    std.text.join(names, " ")
}
fn name_of_action(action: typing.Action) -> str {
    match action {
        .Undo => "Undo", .Redo => "Redo", .Cut => "Cut", .Copy => "Copy", .Paste => "Paste", .PastePlain => "PasteAndMatchStyle"
        .Delete => "Delete", .SelectAll => "SelectAll"
    }
}
fn name_of(command: typing.Command) -> str {
    match command {
        .Move { way, by, extends } => "Move\${goal(way, by)}\${if extends { "AndModifySelection" } else { "" }}"
        .Delete { way, by } => "Delete\${goal(way, by)}"
        .Transpose => "Transpose"
        .Yank => "Yank"
        .Scroll(.PageUp) => "ScrollPageBackward"
        .Scroll(.PageDown) => "ScrollPageForward"
        .Scroll(.ToStart) => "ScrollToBeginningOfDocument"
        .Scroll(.ToEnd) => "ScrollToEndOfDocument"
    }
}
fn goal(way: typing.Way, by: typing.Unit) -> str {
    let side = match way { .Left => "Left", .Right => "Right", .Backward => "Backward", .Forward => "Forward" }
    let (is_back, is_side) = (way.is_back(), way is .Left | .Right)
    let end = if is_back { "Beginning" } else { "End" }
    match by {
        .Character => side
        .Word => "Word$side"
        .Line => if is_back { "Up" } else { "Down" }
        .LineEnd => if is_side { "To\${side}EndOfLine" } else { "To\${end}OfLine" }
        .Paragraph => "Paragraph$side"
        .ParagraphEnd => "To\${end}OfParagraph"
        .Page => if is_back { "PageUp" } else { "PageDown" }
        .DocumentEnd => "To\${end}OfDocument"
    }
}`,
  ['typing', 'view']
);

const NAMED = [
  ...['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'],
  ...['PageUp', 'PageDown', 'Backspace', 'Delete'],
];
/** What can be held down with a key. */
const held = (names) =>
  names.reduce(
    (all, name) => [...all, ...all.map((h) => `${h}${name}+`)],
    ['']
  );
const KEYS = [
  ...held(['Control', 'Alt', 'Shift', 'Meta']).flatMap((h) =>
    NAMED.map((key) => h + key)
  ),
  ...held(['Alt', 'Shift']).flatMap((h) =>
    [...'abcdefghijklmnopqrstuvwxyz'].map((key) => `Control+${h}${key}`)
  ),
  // A Mac has no such key, and alone it lets letters take the place of others, which ours don't do.
  ...(isMac ? [] : ['Control+Insert', 'Shift+Insert', 'Alt+Insert']),
];

/** Twelve paragraphs, each of which takes several lines in the field. */
const write = (words) =>
  Array.from({ length: 12 }, (_, i) => `${i} ${words}`).join('\n');
const text = write('one, two-three and (more) words. Nobody reads them here');
const hebrew = write('אחת, שתיים-שלוש ועוד (כמה) מילים. אף אחד לא קורא אותן');
const start = text.indexOf('\n6 ') + 1;
const middle = hebrew.indexOf('\n6 ') + 30;
/** Where commands that are alike do different things: at both ends of a paragraph, and where left isn't backward. */
const PLACES = [
  { text, from: start, to: start },
  { text, from: start - 1, to: start - 1 },
  { text, from: start + 5, to: start + 30 },
  { text: hebrew, from: middle, to: middle, dir: 'rtl' },
];

/** Runs in the page: puts a field there, in which there is more to see above and below, and something to undo and redo. */
function show({ text, from, to, dir = 'ltr' }) {
  const it = document.createElement('textarea');
  Object.assign(it, { value: text, dir });
  it.style = 'width: 200px; height: 130px; font: 16px/20px sans-serif';
  document.body.replaceChildren(it);
  it.focus();
  for (const letter of ['x', 'y']) {
    it.setSelectionRange(text.length, text.length);
    document.execCommand('insertText', false, letter);
  }
  document.execCommand('undo');
  it.setSelectionRange(from, to);
  it.scrollTop = 300;
  window.log = [];
  for (const type of ['copy', 'cut', 'paste', 'beforeinput'])
    it.addEventListener(type, (event) => {
      const { clipboardData, inputType } = event;
      window.log.push([type, inputType, clipboardData?.types.join()].join(' '));
      if (type !== 'copy' && type !== 'cut') return;
      // The next one who pastes finds the same.
      clipboardData.setData('text/plain', 'copied');
      clipboardData.setData('text/html', '<b>copied</b>');
      event.preventDefault();
    });
}
/** Runs in the page: what there is now. */
function look() {
  const it = document.querySelector('textarea');
  const { value, selectionStart, selectionEnd, selectionDirection } = it;
  const selected = [selectionStart, selectionEnd, selectionDirection];
  return { selected, top: it.scrollTop, log: window.log, value };
}

/** What is different in Chrome at one place. */
async function differences(browser, place, answers) {
  const page = await browser.newPage();
  const devtools = await page.context().newCDPSession(page);
  const after = async (act) => {
    await page.evaluate(show, place);
    await act();
    return page.evaluate(look);
  };
  await after(() => run(devtools, ['Copy']));
  const found = [];
  for (const [i, name] of KEYS.entries()) {
    // One place is enough to see that nothing happens.
    if (!answers[i] && i % PLACES.length !== PLACES.indexOf(place)) continue;
    const theirs = await after(() => press(page, devtools, keyOf(name)));
    const ours = await after(() => run(devtools, answers[i].split(' ')));
    for (const [what, is] of Object.entries(theirs))
      if (!isDeepStrictEqual(is, ours[what]))
        found.push(
          `${name} at ${PLACES.indexOf(place)}: ${what} is ${JSON.stringify(is)}, and after ${answers[i] || 'nothing'} ${JSON.stringify(ours[what])}`
        );
  }
  return found;
}

test('keys do in Chrome what they do here', async (t) => {
  const { chromium } = require('playwright-core');
  const args = ['--disable-smooth-scrolling'];
  const browser = await chromium.launch({ channel: 'chrome', args });
  after(() => browser.close());
  const answers = ask(KEYS);
  const found = [];
  // One after another, because all pages have the same clipboard.
  for (const place of PLACES)
    found.push(...(await differences(browser, place, answers)));
  t.diagnostic(`${KEYS.length} keys at ${PLACES.length} places`);
  assert.deepEqual(found, []);
});
