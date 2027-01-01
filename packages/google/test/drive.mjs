// Google Drive with an account, for all of Google Docs in GT Page: a person who signs in and out in Google's window, chooses
// documents there or makes new ones, and a computer that keeps copies.
import { GoogleError } from '../../../apps/page/src/library/googleClient.ts';
import { connect } from './line.mjs';
import { Google, wait } from './world.mjs';

/** What a token is called on both desks. */
const nameOf = (session) => session?.value.split('.')[1] ?? '';

export class Drive extends Google {
  #tokens = 0;
  constructor(...all) {
    super(...all);
    this.line = connect(this.client);
    const { metadata, get } = this.client;
    Object.assign(this.client, {
      // It can take Drive a while to know a new document.
      metadata: (id) =>
        this.isHidden(id)
          ? this.answer('metadata', [id], () => this.miss())
          : metadata(id),
      get: (id) =>
        this.isHidden(id)
          ? this.answer('get', [id], () => this.miss())
          : get(id),
      recent: () => this.answer('recent', [], () => this.recent()),
      create: (title) =>
        this.answer('create', [title], (_, c) => this.create(title, c)),
    });
  }
  isHidden = (id) => !(this.files[id]?.from <= this.time.now);
  miss() {
    throw new GoogleError('missing');
  }
  file(...all) {
    return { ...super.file(...all), from: 0 };
  }
  recent() {
    const files = Object.values(this.files).filter(
      ({ id }) => !this.isHidden(id)
    );
    return files.map(({ id, title }, i) => ({
      id,
      title,
      modified: i ? `2026-12-0${i}T10:00:00.000Z` : 'then',
    }));
  }
  create(title, c) {
    const id = 'new' + Object.keys(this.files).length;
    this.files[id] = {
      ...this.file(id, 0),
      title,
      from: this.time.now + (c.is(0.5) ? 0 : c.below(4000)),
    };
    return id;
  }

  /** What the person does in Google's window. Nobody hears of it when GT Page doesn't wait any more. */
  async ask({ pick, id, session }) {
    const c = this.note('ask', [pick, id ?? '', nameOf(session)]);
    const [what, lifetime] = [
      c.next(),
      c.pick([2500, 20000, 3600000, 3600000, 3600000]),
    ];
    await wait(60 + c.next() * c.pick([300, 2500, 9000]));
    if (what < 0.05) return { failure: 'browser' };
    if (what < 0.15)
      return { failure: c.pick(['auth', 'load', 'file', 'expired']) };
    if (what < 0.25 && !session) return {};
    const chosen = id && c.is(0.8) ? id : c.pick(Object.keys(this.files));
    return {
      session: session ?? {
        value: `${this.line}.${++this.#tokens}`,
        expires: this.time.now + lifetime,
      },
      ...(pick && c.is(0.85) && { id: chosen }),
    };
  }
  /** Whether Google says that it took the access back. */
  async revoke({ value }) {
    const c = this.note('revoke', [nameOf({ value })]);
    await wait(c.next() * 400);
    return c.is(0.8);
  }
  /** Whether there is room for a copy on this computer. */
  async keep() {
    const c = this.note('keep', []);
    await wait(c.next() * 60);
    return c.is(0.9);
  }
}
