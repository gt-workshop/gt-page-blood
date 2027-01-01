// Somebody with two computers, one with the original and one with ours, who does the same on both.
import assert from 'node:assert/strict';
import { parseMarkdown } from '../../../../apps/page/src/editor/markdown.ts';
import { assertSame } from '../../test/html.mjs';
import {
  BEGINNINGS,
  CONFIRMING,
  KEYS,
  LISTS,
  confirms,
  favorite,
  liking,
  links,
  openLinks,
  textsFor,
  ways,
} from './wishes.mjs';
import { Numbers } from './world.mjs';

const SHORT = [0, 0, 1, 5, 40, 300, 1500, 5000, 6000];
const LONG = [16_000, 61_000, 300_000];

/**
 * What GitHub was asked, with what was read at one moment in an order of its own. A sign-in lets two things begin that each
 * read something, and which of them is first says nothing. What was changed stays where it was.
 */
function inOrder(asked) {
  const groups = [];
  for (const one of asked) {
    const reads = one.what.startsWith('GET ');
    const last = groups.at(-1);
    if (reads && last?.reads && last.at === one.at) last.all.push(one);
    else groups.push({ reads, at: one.at, all: [one] });
  }
  return groups.flatMap(({ all }) =>
    all.toSorted((a, b) => a.what.localeCompare(b.what))
  );
}

export class Life {
  /** What they have done. */
  path = [];
  #asked = 0;
  /** `r` decides what they do, and `saw` hears what was on the screen whenever both have shown the same. */
  constructor({ r, clock, theirs, ours, saw }) {
    Object.assign(this, { r, clock, theirs, ours, saw });
    this.numbers = [theirs, ours].map(() => new Numbers(clock.now));
  }
  async start() {
    this.#both((computer) => computer.start());
    await this.#wait(1000);
    for (const [wanted, ms] of this.r.pick(BEGINNINGS)) {
      const found = this.#known(wanted);
      if (found) await this.#do(...found, ms);
    }
  }
  end() {
    this.#both((computer) => computer.end());
  }

  /** Does something, and waits for a while. */
  async step() {
    const { r } = this;
    const [, name, act] = this.#choose(this.#choices());
    await this.#do(name, act, r.pick(r.chance(0.9) ? SHORT : LONG));
  }
  async #do(name, act, ms) {
    this.path.push(`${name} ${ms}`);
    act();
    await this.#wait(ms);
  }
  async #wait(ms) {
    await this.clock.settle();
    this.#compare();
    await this.clock.pass(ms, () => this.#compare());
  }
  /** What it is called, and how it is done, if it can be done now. Something to press has such a name, or is like this. */
  #known(wanted) {
    if (typeof wanted === 'string')
      return this.#words()
        .find(([, name]) => name.startsWith(wanted))
        .slice(1);
    const { screen } = this.theirs;
    const [name] =
      typeof wanted === 'function'
        ? screen.controls(wanted)
        : screen.controls().filter((name) => wanted.test(name));
    return name && [`press ${name}`, () => this.#press(name)];
  }
  /** One of these, as likely as they say. */
  #choose(choices) {
    const all = choices.reduce((sum, [weight]) => sum + weight, 0);
    let at = (this.r.below(1e6) / 1e6) * all;
    return choices.find(([weight]) => (at -= weight) < 0) ?? choices.at(-1);
  }

  /** What they can do now, and how likely each of it is. */
  #choices() {
    const { hasDialog } = this.theirs.screen;
    return [
      ...this.#presses(),
      ...this.#writes(hasDialog ? 3 : 1),
      [3, 'wait', () => {}],
      [1, 'come back', () => this.#both((computer) => computer.focus())],
      [1, 'interfere', () => this.#interfere()],
      ...(hasDialog
        ? [[0.5, 'press Escape', () => this.#press('Escape')]]
        : [...this.#keys(), ...this.#words()]),
    ];
  }
  #presses() {
    const { r, theirs } = this;
    const isAlone = (node) => !LISTS.some(([, is]) => is(node));
    const press = (weight, name) => [
      weight,
      `press ${name}`,
      () => this.#press(name),
    ];
    const alone = theirs.screen
      .controls((node) => isAlone(node) && !confirms(node))
      .map((name) => press(liking(name), name));
    const lists = LISTS.map(([weight, is]) => [
      weight,
      theirs.screen.controls(is),
    ]);
    return [
      ...alone,
      ...theirs.screen
        .controls(confirms)
        .map((name) => press(CONFIRMING, name)),
      ...lists
        .filter(([, names]) => names.length)
        .map(([weight, names]) => press(weight, favorite(names, r))),
    ];
  }
  #writes(weight) {
    return this.theirs.fields().map((name) => {
      const text = this.r.pick(textsFor(name));
      return [
        weight,
        `write “${text}” in ${name}`,
        () => this.#both((computer) => computer.write(name, text)),
      ];
    });
  }
  #keys() {
    return Object.entries(KEYS)
      .filter(([name]) => this.theirs.screen.hears(name))
      .map(([name, keys]) => {
        const key = this.r.pick(keys);
        return [
          2,
          `press the key ${key} in ${name}`,
          () => this.#both((computer) => computer.pressKey(name, key)),
        ];
      });
  }
  /** What they do in the document, and the start of GT Page anew. */
  #words() {
    const { r, theirs } = this;
    const url = r.pick(r.chance(0.5) ? openLinks(theirs.github) : links);
    const href = r.pick(ways);
    const { githubTarget } = theirs.shown();
    return [
      [1, `paste ${url}`, () => this.#paste(url)],
      [1, `follow ${href}`, () => this.#follow(href)],
      [githubTarget ? 10 : 3, 'type', () => this.#type()],
      [0.1, 'restart', () => this.#both((computer) => computer.start())],
    ];
  }

  #both(act) {
    act(this.theirs);
    act(this.ours);
  }
  #press(name) {
    this.#both((computer) => assert.ok(computer.press(name), name));
  }
  /** Goes into the document, which closes a menu. */
  #enter() {
    this.#both((computer) => computer.enter());
  }
  #paste(url) {
    this.#enter();
    const [theirs, ours] = [this.theirs, this.ours].map((one) =>
      one.paste(url)
    );
    assert.equal(ours, theirs, `whether ${url} is pasted as a link`);
  }
  #follow(href) {
    this.#enter();
    this.#both((computer) => computer.follow(href));
  }
  /** Somebody else pushes the same to both. */
  #interfere() {
    const own = this.r.below(2 ** 31);
    this.#both(({ github }) => github.interfere(own));
  }
  /** Writes a few words more, or takes the last ones away. */
  #type() {
    this.#enter();
    const { content } = this.theirs.shown();
    const blocks = content.content;
    const more = parseMarkdown(
      this.r.pick(['More.', '**New**', '- a\n- b']),
      'md'
    );
    const next =
      this.r.chance(0.3) && blocks.length > 1
        ? blocks.slice(0, -1)
        : [...blocks, ...more.toJSON().content];
    this.#both((computer) => computer.edit({ ...content, content: next }));
  }

  #compare() {
    const from = this.#asked;
    this.#asked = this.theirs.github.asked.length;
    const [theirs, ours] = [this.theirs, this.ours].map((computer, i) => {
      const { opened, copied, github } = computer;
      const numbered = this.numbers[i].in;
      return {
        asked: inOrder(github.asked.slice(from)),
        html: numbered(computer.html()),
        kept: JSON.parse(numbered(JSON.stringify(computer.kept()))),
        saved: computer.saved(),
        ...{ opened, copied },
      };
    });
    assert.deepEqual(ours.asked, theirs.asked, 'asked');
    assertSame(ours.html, theirs.html, 'on the screen');
    for (const what of ['opened', 'copied', 'kept', 'saved'])
      assert.deepEqual(ours[what], theirs[what], what);
    this.saw(theirs.html, theirs.asked);
  }
}
