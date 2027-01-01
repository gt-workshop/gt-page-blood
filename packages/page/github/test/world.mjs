// What two computers have in common, one with the original and one with ours: the time, the names that are made up, and a
// GitHub for each that says the same as long as it is asked the same.
import { createHash } from 'node:crypto';
import { random } from '../../../github/test/random.mjs';
import { Server } from '../../../github/test/server.mjs';
import { wait } from '../../test/clock.mjs';

/** How long answers are on their way. Nobody waits for the last ones. */
const DELAYS = [0, 0, 0, 0, 5, 40, 300, 1500, 1500, 6000, 70_000];

export class GitHub extends Server {
  /** What it was asked, and when. */
  asked = [];
  #counts = new Map();
  constructor(seed, clock, moods) {
    super(random(seed), moods);
    Object.assign(this, { seed, clock });
  }
  /** What becomes of a request depends only on how often it came before, and not on others that are on their way. */
  ask(request) {
    const { method, url, body, headers } = request;
    const what = `${method} ${url}`;
    const count = (this.#counts.get(what) ?? 0) + 1;
    this.#counts.set(what, count);
    const own = createHash('sha1').update(`${this.seed} ${count} ${what}`);
    this.r = random(own.digest().readUInt32BE());
    request.ms = this.calm < 1 ? this.r.pick(DELAYS) : 5;
    const { authorization } = headers;
    this.asked.push({ at: this.clock.now, what, body, authorization });
    return super.ask(request);
  }
  pause = ({ ms }, signal) => (ms ? wait(ms, signal) : undefined);
  /** Somebody else pushes a change, which `chance` decides. */
  interfere(chance) {
    this.r = random(chance);
    super.interfere();
  }
}

/** Names for one computer. They begin with the time, and both computers make up the same at the same time. */
export class Names {
  #at = 0;
  #count = 0;
  constructor(clock) {
    this.clock = clock;
  }
  /** The 16 bytes of the next one. */
  next() {
    const { now } = this.clock;
    this.#count = now === this.#at ? this.#count + 1 : 0;
    this.#at = now;
    const bytes = Buffer.alloc(16);
    bytes.writeUIntBE(now, 0, 6);
    bytes.writeUInt8(0x40, 6);
    bytes.writeUInt8(this.#count, 7);
    bytes.writeUInt8(0x80, 8);
    return bytes;
  }
  /** The same as a text. */
  uuid = () =>
    this.next()
      .toString('hex')
      .replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
}

/** Numbers for the documents of one computer, since each version also makes up names that it doesn't use. */
export class Numbers {
  #all = new Map();
  /** All names from about that time begin with the same digits, by which they are found quickly. */
  constructor(now) {
    const start = now.toString(16).padStart(12, '0').slice(0, 3);
    this.names = new RegExp(
      `${start}[\\da-f]{5}(-[\\da-f]{4}){3}-[\\da-f]{12}`,
      'g'
    );
  }
  /** The text with the number of each document in place of its name. */
  in = (text) =>
    text.replace(this.names, (name) => {
      if (!this.#all.has(name)) this.#all.set(name, `own-${this.#all.size}`);
      return this.#all.get(name);
    });
}

/** What other tests compare: the editor with its grades, and what closed menus have inside, which ours leaves out. */
const LEFT_OUT = /class="(stats-slot|real-page|menu [^"]*"[^>]* inert=")"/;
/** The page around that. */
export function around(html) {
  let out = '';
  let from = 0;
  for (const { 0: tag, index } of html.matchAll(/<div [^>]*>/g)) {
    if (index < from || !LEFT_OUT.test(tag)) continue;
    const inside = index + tag.length;
    const tags = /<(\/?)div\b/g;
    tags.lastIndex = inside;
    let end = inside;
    for (let depth = 1; depth; ) {
      const next = tags.exec(html);
      depth += next[1] ? -1 : 1;
      end = next.index;
    }
    out += html.slice(from, inside);
    from = end;
  }
  return out + html.slice(from);
}
