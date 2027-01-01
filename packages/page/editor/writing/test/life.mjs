// Somebody with both versions in front of them, in which they do the same.
import assert from 'node:assert/strict';
import { below, pick } from '../../../../chatgpt/test/random.mjs';
import { plain } from '../../../test/html.mjs';
import { ChatGPT } from './chatgpt.mjs';
import { someDocument, someEdit } from './documents.mjs';
import { Ours } from './ours.mjs';
import { Theirs } from './theirs.mjs';

const STATS = 'doc-stats';
const NOTES = 'margin-notes';
/** How long they wait after something, in milliseconds. */
const WAITS = [0, 0, 1, 20, 60, 70, 300, 1000, 2100, 6000, 31_000];

export class Life {
  /** What they have done. */
  path = [];
  /** `saw` hears what was on the page whenever both have shown the same. */
  constructor(time, saw, isLong) {
    const content = someDocument(isLong);
    const chatgpt = below(5) ? new ChatGPT() : undefined;
    this.theirs = new Theirs(content, chatgpt?.session);
    this.ours = new Ours(content, !!chatgpt);
    Object.assign(this, { time, saw, chatgpt });
  }
  close() {
    this.theirs.close();
    this.ours.close();
  }

  /** Does something, and waits for a while. */
  async step() {
    const acts = ['type', 'type', 'press', 'press', 'click', 'wait'];
    if (this.chatgpt?.asked())
      acts.push('answer', 'answer', 'answer', 'answer');
    await this.#after(pick(acts), pick(WAITS));
  }
  async #after(act, ms) {
    this.path.push(act);
    this.#acts[act]();
    await this.time.settle();
    this.#compare();
    this.path.push(ms);
    await this.time.pass(ms, () => this.#compare());
  }

  #both(act) {
    act(this.theirs);
    act(this.ours);
  }
  #acts = {
    wait() {},
    type: () => {
      const edit = someEdit(this.theirs.view.state.doc);
      this.path.push(JSON.stringify(edit));
      this.#both((page) => page.edit(edit));
    },
    /** Presses something beside the text, or moves one of the handles for hard sentences. */
    press: () => {
      const part = pick([STATS, NOTES, NOTES]);
      const controls = this.theirs.controls(part);
      assert.deepEqual(
        this.ours.controls(part),
        controls,
        'what can be pressed'
      );
      const handles = this.theirs.handles();
      if (part === STATS && handles.length && below(3))
        return this.#slide(handles);
      if (!controls.length) return;
      const index = below(controls.length);
      this.path.push(controls[index]);
      this.#both((page) => page.press(part, index));
      // Whoever goes to a passage closes the popup.
      if (part === STATS && controls[index].startsWith('“')) this.#acts.close();
    },
    close: () => this.#both((page) => page.closePopup()),
    /** Clicks on a mark, or beside all of them. */
    click: () => {
      const index = below(this.theirs.marks().length + 1);
      this.path.push(index);
      this.#both((page) => page.click(index));
    },
    answer: () => this.chatgpt.answer(this.ours),
  };
  #slide(handles) {
    const index = below(handles.length);
    const { min, max } = handles[index];
    const grade = min + below(max - min + 1);
    this.path.push(`${index} to ${grade}`);
    this.#both((page) => page.slide(index, grade));
  }

  #compare() {
    const { theirs, ours } = this;
    assert.deepEqual(ours.state(), plainly(theirs.state()), 'the document');
    assert.deepEqual(plainly(ours.marks()), theirs.marks(), 'its marks');
    const [own, html] = [ours.html(), theirs.html()];
    isSame(partOf(own, STATS), partOf(html, STATS), 'the statistics');
    isSame(notesIn(own), notesIn(html), 'the notes');
    if (this.chatgpt)
      assert.deepEqual(
        plainly(ours.asked()),
        plainly(this.chatgpt.asked()),
        'asked'
      );
    this.saw(html);
  }
}

const plainly = (value) => value && JSON.parse(JSON.stringify(value));
/** Two lists have to be the same. Otherwise it shows where the first difference is. */
function isSame(ours, theirs, what) {
  const most = Math.max(ours.length, theirs.length);
  for (let i = 0; i < most; i++)
    if (ours[i] !== theirs[i]) {
      const near = (lines) => lines.slice(Math.max(0, i - 12), i + 4);
      assert.deepEqual(near(ours), near(theirs), `${what}, line ${i}`);
    }
}
/**
 * The notes. Until a changed document has been graded, the original doesn't show what has come of a request in the meantime,
 * and ours does.
 */
function notesIn(html) {
  const notes = partOf(html, NOTES);
  if (!notes.some((line) => line.includes('class="note-dismiss" disabled')))
    return notes;
  let isFix = false;
  return notes.flatMap((line) => {
    if (line.startsWith('<article')) isFix = false;
    isFix ||= line.includes('class="note-fix');
    return isFix ? [] : [line.replace('</article>', '')];
  });
}
/** The element with this class, line by line, if the page has one. */
function partOf(html, name) {
  const from = html.search(
    new RegExp(`<\\w+(?: [\\w-]+="[^"]*")* class="${name}"`)
  );
  if (from < 0) return [];
  const rest = html
    .slice(from)
    .replace(/<\/?(path|line|rect|circle)[^>]*>/g, '');
  let depth = 0;
  for (const { 0: tag, 1: kind, index } of rest.matchAll(/<\/?(\w+)[^>]*>/g)) {
    if (kind === 'input' || kind === 'br') continue;
    depth += tag[1] === '/' ? -1 : 1;
    if (!depth) return plain(rest.slice(0, index)).split('\n');
  }
  throw new Error(`${name} has no end`);
}
