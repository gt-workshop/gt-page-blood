// Somebody with two computers, one with the original and one with ours, on which they do the same.
import assert from 'node:assert/strict';
import { issuer } from '../../../../../apps/desktop/src/pangramAuth.ts';
import { below, maybe, pick } from '../../../../pangram/test/texts.mjs';
import { assertSame } from '../../../test/html.mjs';
import { someDocument, someEdit } from './writing.mjs';

const SHORT = [0, 0, 1, 59, 60, 300, 800];
const LONG = [1999, 2000, 3000, 7000];
const often = (times, name) => Array(times).fill(name);
const DISMISS = 'Dismiss comment';
const CANCEL = 'Cancel Pangram sign-in';
/** What is on the screen when Pangram has found something. */
export const PASSAGE = 'gt-pangram.likelyAI';
/** The same when somebody has opened the list of that. */
export const LINK = '"match-link"';
// What people do who know what they want: they sign in, or turn the checks off or on.
const SIGN_IN = ['Connect Pangram', 'visit', 'Done'];
const TURN = [
  'Pangram Settings',
  'Check documents automatically',
  'Save changes',
];

export class Life {
  /** What they have done. */
  path = [];
  /** Their documents, as they were at first and as they are now, and whether anybody may copy what is in them. */
  library = [];
  /** Whether an editor of their own shows them. */
  isCustom = false;
  /** What they have in mind. They do each of it as soon as they can. */
  #plan = maybe(2) ? [...SIGN_IN] : [];
  #compared = 0;
  /** What both have shown last. */
  #html = '';
  /** `saw` hears what was on the screen whenever both have shown the same. */
  constructor(clock, keychain, theirs, ours, saw) {
    Object.assign(this, { clock, keychain, theirs, ours, saw });
    this.#acts.open();
  }

  /** Does something, and waits for a while. */
  async step() {
    const { names, waits } = this.#choices();
    const isPlanned = names.includes(this.#plan[0]);
    const name = isPlanned ? this.#plan.shift() : pick(names);
    const ms = pick(waits);
    this.path.push(`${name} ${ms}`);
    // Whoever takes a note away may want to see it again.
    if (name === DISMISS && maybe(2)) this.#plan = [...TURN, ...TURN];
    if (name in this.#acts) this.#acts[name]();
    else if (name !== 'wait') this.#press(name);
    await this.clock.settle();
    this.#compare();
    await this.clock.pass(ms, () => this.#compare());
  }

  /** What they can do now. Some of it they do more often. */
  #choices() {
    const { theirs, clock } = this;
    // The original only hears of the end of a sign-in when it asks again.
    if (theirs.isBehind) return { names: ['wait'], waits: [60, 800] };
    const reachable = new Set(theirs.screen.controls());
    // Notes have tests of their own. Here they only go away now and then.
    const canDismiss = reachable.delete(DISMISS);
    const controls = [...reachable].filter((name) => !name.includes('“'));
    if (theirs.screen.hasDialog)
      return {
        names: [...controls, 'Escape', 'wait', 'wait'],
        waits: [...SHORT, ...LONG, 61_000],
      };
    const more = ['wait', 'open', this.isCustom ? 'wait' : 'type'];
    if (theirs.canReload) more.push('reload');
    if (this.isCustom) more.push(...often(10, 'editor'));
    if (theirs.list)
      more.push(...often(this.#html.includes(LINK) ? 5 : 20, 'expand'));
    if (canDismiss)
      more.push(...often(this.#html.includes(PASSAGE) ? 5 : 1, DISMISS));
    if (controls.includes(CANCEL)) {
      // Whoever cancels now stops the original's last request. Ours waits for the answer, and gives the session back.
      if (theirs.isSigningIn) return { names: more, waits: SHORT };
      // After half of its ten minutes nobody comes back any more, so that the time is over before or after a visit.
      if (clock.now - this.pressedAt > 300_000)
        return { names: more, waits: [600_000] };
      return {
        names: [...controls, ...more, ...often(6, 'visit')],
        waits: [...SHORT, 7000, pick([800, 800, 301_000])],
      };
    }
    // The browser can also come back from a sign-in that is over.
    if (theirs.isOpen && theirs.opened.length) more.push('visit');
    const { noReading, noWriting } = this.keychain;
    more.push('restart', ...often(noReading || noWriting ? 5 : 1, 'lock'));
    if (controls.includes('Connect Pangram'))
      return {
        names: [...controls, ...controls, ...controls, ...more],
        waits: [...SHORT, ...LONG],
      };
    const { canCopy } = this.document;
    more.push('open', 'back', ...often(5, 'wait'));
    if (!this.isCustom) {
      more.push('editor', 'undo', ...often(canCopy ? 1 : 5, 'share'));
      more.push(...often(10, 'type'));
    }
    const settings = often(theirs.paper.isOn ? 1 : 8, controls).flat();
    return {
      names: [...settings, ...more],
      waits: [...SHORT, ...LONG, ...LONG, 61_000],
    };
  }
  #both(act) {
    act(this.theirs);
    act(this.ours);
  }
  #press(name) {
    if (name === 'Connect Pangram') this.pressedAt = this.clock.now;
    this.#both((computer) => assert.ok(computer.press(name), name));
  }
  #acts = {
    open: () => {
      const doc = someDocument();
      const key = `${this.library.length}`;
      this.library.push({ key, first: doc, doc, canCopy: !maybe(8) });
      this.#show(this.library.at(-1));
    },
    /** Opens one that was open before. */
    back: () => this.#show(pick(this.library)),
    /** From now on nobody may copy what is in the document, or everybody may again. */
    share: () => {
      this.document.canCopy = !this.document.canCopy;
      this.#show(this.document);
    },
    /** An editor of their own takes the place of ours, or goes away again. */
    editor: () => {
      this.isCustom = !this.isCustom;
      this.#show(this.document);
    },
    type: () => this.#change(someEdit),
    undo: () =>
      this.#change(({ tr }) =>
        tr.replaceWith(0, tr.doc.content.size, this.document.first.content)
      ),
    /** The browser comes back from the sign-in, mostly with a code. */
    visit: () => {
      const { screen, opened } = this.theirs;
      const visit = someVisit(
        opened.at(-1),
        screen.controls().includes(CANCEL)
      );
      this.#both((computer) => void computer.visit(visit));
    },
    /** Opens the list of what Pangram has found, or closes it. */
    expand: () => this.#both((computer) => computer.expand()),
    lock: () =>
      Object.assign(this.keychain, {
        noReading: maybe(4),
        noWriting: maybe(4),
      }),
    /** Loads the window again. */
    reload: () => {
      this.#both((computer) => computer.reload());
      this.#show(this.document);
    },
    /** Starts GT Page again, now and then another build of it. */
    restart: () => {
      this.clock.clear();
      const build = pick(['x', 'x', 'x', 'y']);
      this.#both((computer) => computer.start(build));
      this.#show(this.document);
    },
  };
  #show(document) {
    this.document = document;
    this.#both((computer) => computer.open(document, this.isCustom));
  }
  #change(edit) {
    const { state } = this.theirs.paper.read().view;
    const tr = edit(state);
    if (tr.doc === state.doc) return;
    this.document.doc = tr.doc;
    this.#both((computer) => computer.edit(tr));
  }

  #compare() {
    const { theirs, ours } = this;
    const from = this.#compared;
    this.#compared = theirs.asked.length;
    assert.deepEqual(ours.asked.slice(from), theirs.asked.slice(from), 'asked');
    assert.deepEqual(ours.opened, theirs.opened, 'opened in the browser');
    assert.deepEqual(
      ours.pages.map(read),
      theirs.pages.map(read),
      'said there'
    );
    if (theirs.isBehind) return;
    const html = theirs.html();
    assertSame(ours.html(), html, 'on the screen');
    assert.deepEqual(ours.marks(), theirs.marks(), 'in the document');
    assert.deepEqual(plain(ours.kept()), plain(theirs.kept()), 'kept');
    this.#html = html;
    this.saw(html);
  }
}

/**
 * How the browser comes back from this page: mostly with a code, or because the person said no, or because of somebody else.
 * It can only end a sign-in that still goes on.
 */
function someVisit(url, goesOn) {
  const own = new URL(url).searchParams.get('state');
  const isOwn = !maybe(8);
  const query = new URLSearchParams({ state: isOwn ? own : 'x', iss: issuer });
  if (maybe(8)) query.set('error', 'access_denied');
  else query.set('code', `code-${below(99)}`);
  return { query: String(query), isAnswer: isOwn && goesOn };
}

/** What a page in the browser says. How it looks belongs to `site`. */
const read = ({ status, body }) => [
  status,
  ...body
    .replace(/<script.*?<\/script>|<[^>]*>/gs, '\n')
    .split(/\s*\n\s*/)
    .filter(Boolean),
];
/** Without what is `undefined`, in any order. */
const plain = (value) =>
  JSON.parse(
    JSON.stringify(value, (_, v) =>
      v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort())
        : (v ?? undefined)
    )
  );
