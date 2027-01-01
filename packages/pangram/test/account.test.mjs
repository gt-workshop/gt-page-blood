// Random journeys with an account, compared with the original's main process: signing in, checks, settings, signing out
// and starting again, while servers and the keychain do as they like. Both have to ask the same, keep the same on the
// computer, find the same and say the same.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import timers from 'node:timers/promises';
import { issuer, resource } from '../../../apps/desktop/src/pangramAuth.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { Ours } from './ours.mjs';
import { conversation } from './pangram.mjs';
import { Shared, ourNet, theirNet } from './servers.mjs';
import { signinReply } from './signins.mjs';
import { USES, below, maybe, mood, odd, pick, prose, seed } from './texts.mjs';
import { Theirs } from './theirs.mjs';

const { fast, folder } = await build(
  `
pub fn start(build: str) -> pangram.State needs { host.Settings, pangram.Memory } { pangram.State.start(build) }
pub fn on(mut s: pangram.State, move msg: pangram.Msg, mut asks: Vec<pangram.Ask>) needs { std.sys.Clock } { s.on(move msg, mut asks) }
pub fn perform(move job: pangram.Job) -> pangram.Msg
    needs {
        host.Net, host.Secrets, host.Settings, host.Accounts, host.Browser, host.Visits, pangram.Memory, std.sys.Clock, std.sys.Random, std.tasks.Tasks
    } {
    pangram.perform(move job) { is_connected =>
        host.Page.with_scripts("\${if is_connected { "Pangram connected" } else { "Pangram didn’t connect" }} \${host.NONCE}")
    }
}
pub fn settings_of(s: pangram.State) -> Option<pangram.SettingsWindow> { s.settings_window() }
pub fn text_of(why: pangram.Trouble) -> str { why.problem().text() }`,
  USES,
  { onlyFast: true }
);

const START = Date.UTC(2027, 0, 1);

/** What both versions see of the world. Each has a clock of its own, which goes on while it waits. */
const now = { theirs: START, ours: START };
const keychain = {};
let text = '';
let talk = [];

const shared = new Shared((url, body) => {
  if (url !== resource) return signinReply(url, body);
  if (JSON.parse(body).method === 'initialize') talk = conversation(text);
  return talk.shift();
});

/** How the browser comes back from the page that was opened, or how somebody else tries to. */
function visitFrom(page) {
  const state = new URL(page).searchParams.get('state');
  const iss = encodeURIComponent(issuer);
  const fields = [
    odd(20, `state=${state}`, [
      `state=${state}x`,
      'state=',
      `st%61te=${state}`,
      `state=${state}&state=${state}`,
      `State=${state}`,
      `state=%${state}`,
      '',
    ]),
    odd(20, `iss=${iss}`, [
      `iss=${issuer}`,
      `iss=${iss}%2F`,
      `iss=${iss}&iss=x`,
      `iss=${iss.replace('h', '%68')}`,
      `iss=${iss}+`,
      'iss',
      '',
    ]),
    odd(12, pick(['code=abc', 'code=a%2Fb%2B', 'code=~!x', 'code=a=b']), [
      'code=',
      'code=a+b',
      'code=a%20b',
      'code=a&code=b',
      'code=%zz',
      'code=%C3%BC',
      'code=%ff',
      `code=${'x'.repeat(16385)}`,
      '',
      'error=access_denied',
      'code=abc&error=access_denied',
      'code=abc&error=',
    ]),
  ];
  if (maybe(3)) fields.reverse();
  if (maybe(5))
    fields.splice(below(3), 0, pick(['scope=openid', '', 'session_state=5']));
  const headers = {
    host: odd(25, '127.0.0.1:9465', [
      'localhost:9465',
      '127.0.0.1',
      '127.0.0.1:9466',
      '',
    ]),
  };
  if (maybe(25 * mood.calm))
    headers[
      pick([
        'forwarded',
        'x-forwarded-for',
        'x-forwarded-host',
        'X-Forwarded-Host',
      ])
    ] = pick(['', 'example.org']);
  return {
    method: odd(25, 'GET', ['POST', 'HEAD', 'PUT']),
    query: `?${fields.join('&')}`,
    headers,
  };
}

const settings = (value) => ({ $: 'Settings', _0: value });
const setup = (value) => ({ $: 'Setup', _0: value });
const choose = (on) => ({ $: 'Choose', _0: on });

/** One person with two computers, on which they do the same. */
class Journey {
  visits = 0;
  /** What was opened so far. */
  texts = [];
  /** How often there was no room for another check. */
  waits = 0;
  constructor(theirs, ours, requests, isBusy) {
    Object.assign(this, { theirs, ours, requests, isBusy });
  }

  /** What the person can do now. */
  choices() {
    const { isOpen, opened, status } = this.theirs;
    const choices = [...this.#choices(), 'reload'];
    // They can also come back from a sign-in that is over.
    const isLate = isOpen && opened.length && !status.pending;
    return isLate ? [...choices, 'visit'] : choices;
  }
  #choices() {
    const { status, setup } = this.theirs;
    if (status.pending)
      return [
        'visit',
        'visit',
        'visit',
        'visit',
        'lateVisit',
        'cancel',
        'wait',
        'open',
      ];
    if (setup !== undefined)
      return [
        'enable',
        'enable',
        'enable',
        'leave',
        'disconnectAtOnce',
        'open',
      ];
    if (!status.connected)
      return [
        'connect',
        'connect',
        'connect',
        'connect',
        'open',
        'wait',
        'lock',
        'restart',
      ];
    if (this.isBusy && status.enabled)
      return ['open', 'open', 'open', 'openAgain'];
    return [
      'open',
      'open',
      'open',
      'open',
      'open',
      'openAgain',
      'wait',
      'wait',
      'lock',
      'save',
      'save',
      'look',
      'disconnect',
      'restart',
      'forge',
    ];
  }

  next() {
    shared.newStep();
    return pick(this.choices());
  }
  async go(name) {
    this.requests.length = this.ours.asked.length = 0;
    // What both do has to be decided before either does it.
    const given = {
      on: maybe(2),
      ms: pick([800, 5000, 60_000, 599_200, 3_600_000, 90_000_000]),
    };
    if (name === 'visit' || name === 'lateVisit')
      given.visit = visitFrom(this.theirs.opened.at(-1));
    if (name === 'open' || name === 'openAgain') {
      text =
        (name === 'openAgain' && this.texts.length && pick(this.texts)) ||
        prose(1 + below(20));
      this.document = { key: String(this.texts.push(text)), text };
    }
    if (name === 'lock')
      Object.assign(keychain, { noReading: maybe(3), noWriting: maybe(3) });
    if (name === 'restart' || name === 'forge')
      given.build = pick(['x', 'x', 'x', 'y']);
    await this[name](given);
  }
  /** What the person does, in the original and then in ours. */
  async both(theirs, ours) {
    await theirs(this.theirs);
    await this.theirs.follow(this.document);
    // The original gives a token back without waiting for it.
    for (let i = 0; i < 3; i += 1)
      await new Promise((done) => setImmediate(done));
    shared.turn();
    await ours(this.ours);
    // There is no room for another check in this minute.
    for (let timer; (timer = this.ours.timers.get('pangram room')); ) {
      now.ours = START + (timer.at - 1e9) / 1e6;
      this.waits += 1;
      await this.ours.ring('pangram room');
    }
  }

  connect = () =>
    this.both(
      (t) => t.update('login'),
      (o) => o.tell('Press')
    );
  cancel = () =>
    this.both(
      (t) => t.update('cancel'),
      (o) => o.tell('Cancel')
    );
  visit = ({ visit }) => {
    const { method, query, headers } = visit;
    const given = {
      id: ++this.visits,
      method,
      path: '/pangram/callback',
      query: query.slice(1),
      headers: [...new Headers(headers)],
      body: '',
    };
    return this.both(
      (t) => t.visit(visit),
      (o) => o.visit(given)
    );
  };
  /** A visit when the time is nearly over, or just now. */
  lateVisit = async (given) => {
    const ms = pick([0, 1]) + 599_999;
    now.theirs += ms;
    now.ours += ms;
    await this.visit(given);
    await this.wait({ ms: 800 });
  };
  wait = ({ ms }) =>
    this.both(
      async (t) => {
        now.theirs += ms;
        if (t.status.pending) await t.sync('status');
      },
      async (o) => {
        now.ours += ms;
        await o.ring('pangram sign-in');
      }
    );
  enable = () =>
    this.both(
      async (t) => {
        t.setup = undefined;
        await t.update('enable');
      },
      (o) => o.tell(setup('Leave'))
    );
  leave = () =>
    this.both(
      (t) => (t.setup = undefined),
      async (o) => {
        await o.tell(setup(choose(false)));
        await o.tell(setup('Leave'));
      }
    );
  disconnectAtOnce = () =>
    this.both(
      async (t) => {
        t.setup = undefined;
        await t.update('logout');
      },
      (o) => o.tell(setup('Disconnect'))
    );
  disconnect = () =>
    this.both(
      (t) => t.update('logout'),
      async (o) => {
        await o.tell('Press');
        await o.tell(settings('Disconnect'));
      }
    );
  /** Changes the switch in the settings. They close when that worked, and stay open to say why it didn't. */
  save = ({ on }) =>
    this.both(
      async (t) => {
        if (on === t.status.enabled) t.error = '';
        else if (await t.update(on ? 'enable' : 'disable')) t.error = '';
      },
      async (o) => {
        const isSame = on === o.state.isAutomatic;
        await o.tell('Press');
        await o.tell(settings(choose(on)));
        await o.tell(settings(isSame ? 'Close' : 'Save'));
      }
    );
  /** Opens the settings and closes them, which is how an error goes away. */
  look = () =>
    this.both(
      (t) => {
        this.said = {
          isOn: t.status.enabled,
          error: t.error || t.current?.problem || '',
        };
        t.error = '';
      },
      async (o) => {
        await o.tell('Press');
        const { isOn, error } = fast.settingsOf(o.state);
        assert.deepEqual({ isOn, error }, this.said, 'in the settings');
        await o.tell(settings('Close'));
      }
    );
  open = () =>
    this.both(
      () => {},
      (o) => this.#show(o)
    );
  /** Shows the document in ours. In the original, `both` does that. */
  async #show(ours) {
    if (!this.document) return;
    const { key: document, text } = this.document;
    await ours.tell({ $: 'Open', document });
    await ours.tell({ $: 'Read', text, gaps: [] });
  }
  openAgain = () => this.open();
  lock = () =>
    this.both(
      () => {},
      () => {}
    );
  /** What is beside the account says that documents are checked, whether the person wanted it or not. */
  forge = (given) => {
    this.theirs.forge(`active:${given.build}`);
    this.ours.settings.set('pangram-automatic', `active:${given.build}`);
    return this.restart(given);
  };
  restart = ({ build }) =>
    this.both(
      (t) => t.start(build),
      (o) => {
        o.start(`active:${build}`);
        return this.#show(o);
      }
    );
  reload = () =>
    this.both(
      (t) => t.reload(),
      (o) => {
        o.reload();
        return this.#show(o);
      }
    );

  /** What each of them asked, keeps and shows. */
  asked() {
    // The limit for a whole check isn't one of a request.
    for (const request of this.requests)
      if (request.url === resource) request.wait = undefined;
    return { theirs: this.requests, ours: this.ours.asked };
  }
  seen() {
    const { theirs, ours } = this;
    const { state } = ours;
    const say = (why) => (why ? fast.textOf(why) : '');
    const sure = (confidence) => confidence?._0 ?? confidence;
    return {
      theirs: {
        now: now.theirs,
        ...theirs.status,
        notice: undefined,
        isSettingUp: theirs.setup !== undefined,
        error: theirs.error,
        problem: theirs.current?.problem ?? '',
        ranges: theirs.current?.ranges ?? [],
        kept: theirs.kept(),
        opened: theirs.opened,
        pages: theirs.pages.map(pageOf),
      },
      ours: {
        now: now.ours,
        connected: state.isConnected,
        enabled: state.isAutomatic,
        pending: state.signIn !== undefined,
        isSettingUp: state.setup !== undefined,
        error: say(state.error),
        problem: say(state.watch.problem),
        ranges: state.watch.found.map((p) => ({
          start: p.from,
          end: p.to,
          confidence: sure(p.confidence),
        })),
        kept: ours.kept(),
        opened: ours.opened,
        pages: ours.pages.map(pageOf),
      },
    };
  }
}
/** What a page says, without the text that is another one every time. */
function pageOf({ status, headers, body }) {
  const [, nonce] =
    /'nonce-([^']+)'/.exec(headers['content-security-policy']) ?? [];
  const policy = headers['content-security-policy'].replace(nonce, '');
  if (!nonce) return { status, headers, body };
  assert.ok(body.includes(nonce), 'the page has its nonce');
  const says = /Pangram connected|Pangram didn’t connect/.exec(body)?.[0];
  return {
    status,
    headers: { ...headers, 'content-security-policy': policy },
    says,
    nonce: Buffer.from(nonce, 'base64').toString('hex'),
  };
}
/** Without what is `undefined` or `null`, in any order. */
const plain = (value) =>
  JSON.parse(
    JSON.stringify(value, (_, v) =>
      v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort())
        : (v ?? undefined)
    )
  );

test('the same happens to an account', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'pangram-'));
  t.after(() => rmSync(directory, { recursive: true }));
  t.mock.method(Date, 'now', () => now.theirs);
  t.mock.method(performance, 'now', () => now.theirs);
  t.mock.method(timers, 'setTimeout', async (ms) => void (now.theirs += ms));
  syncBuiltinESMExports();
  shared.mockChance(t);
  t.mock.method(globalThis, 'setTimeout', (done, ms) => {
    // Nothing takes as long as a check may.
    if (ms !== 750) return;
    now.ours += ms;
    queueMicrotask(done);
  });
  const clock = {
    now: () => (now.ours - START) * 1e6 + 1e9,
    wall: () => ({ ns: BigInt(now.ours) * 1_000_000n }),
    sleep() {},
  };
  const requests = theirNet(t, shared.answer);
  const seen = {};
  let waits = 0;
  for (let round = 0; round < 150; round += 1) {
    // In a few journeys somebody opens one document after another.
    const isBusy = round % 30 === 0;
    mood.calm = isBusy ? 60 : pick([1, 5, 30]);
    Object.assign(keychain, { noReading: false, noWriting: false });
    now.theirs = now.ours = START;
    shared.newStep();
    const theirs = new Theirs(directory, keychain);
    await theirs.start('x');
    const { asked, net } = await ourNet(folder, shared.answer);
    const ours = await Ours.make(fast, folder, keychain, {
      net,
      clock,
      random: shared,
    });
    ours.asked = asked;
    ours.start('active:x');
    const journey = new Journey(theirs, ours, requests, isBusy);
    const path = [];
    for (let i = 0; i < (isBusy ? 120 : 20); i += 1)
      try {
        path.push(journey.next());
        await journey.go(path.at(-1));
        const { asked, seen: shown } = {
          asked: journey.asked(),
          seen: journey.seen(),
        };
        assert.deepEqual(asked.ours, asked.theirs);
        assert.deepEqual(plain(shown.ours), plain(shown.theirs));
        const { error, problem, ranges } = shown.theirs;
        const kind = error || problem || (ranges.length ? 'found' : 'fine');
        seen[kind] = (seen[kind] ?? 0) + 1;
      } catch (error) {
        console.log(
          `seed ${seed}, round ${round}: ${path.join(', ')} ${JSON.stringify(text)}\n${shared.show()}`
        );
        throw error;
      }
    waits += journey.waits;
  }
  t.diagnostic(JSON.stringify({ ...seen, waits }));
  // All that can happen has to happen, or this compares nothing.
  assert.ok(
    Object.keys(seen).length >= 9 && seen.found > 50 && waits > 2,
    `seed ${seed}: ${JSON.stringify(seen)}, ${waits} waits`
  );
});
