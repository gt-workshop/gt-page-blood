// Random journeys with an account, compared with the original: signing in, settings, fixes, signing out and starting
// again, while OpenAI and the keychain do as they like. Both have to ask OpenAI the same at the same times, say the
// same, and keep the same on the computer.
import assert from 'node:assert/strict';
import crypto, {
  createCipheriv,
  createDecipheriv,
  createPublicKey,
  verify,
} from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { Screen, Writing, cardOf } from './documents.mjs';
import { CLIENT, LATE, OpenAI, mood, replyTo } from './openai.mjs';
import { Ours } from './ours.mjs';
import { below, pick, rarely, seed } from './random.mjs';
import { Theirs } from './theirs.mjs';

const { fast, folder } = await build(
  `
pub fn start() -> chatgpt.State needs { host.Settings } { chatgpt.State.new() }
pub fn on(mut s: chatgpt.State, move msg: chatgpt.Msg, mut asks: Vec<chatgpt.Ask>) needs { std.sys.Clock } { s.on(move msg, mut asks) }
pub fn perform(move job: chatgpt.Job) -> chatgpt.Msg
    needs { host.Net, host.Secrets, host.Settings, host.Files, host.Browser, host.Visits, crypto.Crypto, chatgpt.Signatures, std.sys.Clock, std.sys.Random } {
    chatgpt.perform(move job) { is_connected => site.answer_signin(.Chatgpt, is_connected) }
}
pub fn button(s: chatgpt.State) -> chatgpt.Button { s.button() }
pub fn setup_window(s: chatgpt.State) -> Option<bool> { s.setup_window() }
pub fn settings_window(s: chatgpt.State) -> Option<chatgpt.SettingsWindow> { s.settings_window() }
pub fn email(s: chatgpt.State) -> str { s.email() }
pub fn card(s: chatgpt.State, mark: u32) -> Option<chatgpt.Card> { s.card(mark) }
pub fn text_of(why: chatgpt.Trouble) -> str { why.problem().text() }`,
  ['chatgpt', 'site'],
  { onlyFast: true }
);
const { BloodError } = await import(
  pathToFileURL(join(folder, 'blood-runtime.js')).href
);
const fail = (type, value) => {
  throw new BloodError(type, value);
};

const START = Date.UTC(2027, 0, 1);
const HOST = '3f4c0a1b-2c3d-4e5f-8a9b-0c1d2e3f4a5b';
const bytesOf = (list) => Uint8Array.from(list);

/** The computer that both versions run on, each with files of its own. */
class Computer {
  opened = { theirs: [], ours: [] };
  pages = { theirs: [], ours: [] };
  keychain = { noReading: false, noWriting: false };
  secrets = new Map();
  settings = new Map();
  files = new Map();
  /** What the original drew by chance, by size, for ours to draw the same. */
  drawn = new Map();
  constructor(directory) {
    this.directory = directory;
    this.openai = new OpenAI(this.opened.theirs);
    for (const name of ['chatgpt.enc', 'chatgpt.startup'])
      rmSync(join(directory, name), { force: true });
  }
  draw(n) {
    const bytes = Buffer.from(Array.from({ length: n }, () => below(256)));
    this.drawn.set(n, [...(this.drawn.get(n) ?? []), bytes]);
    return bytes;
  }

  theirs() {
    const { directory, keychain } = this;
    // Its fixes are encrypted in the same way, and ours don't need the keychain.
    const isProfile = (text) => !text.startsWith('{"scope"');
    const safeStorage = {
      isAsyncEncryptionAvailable: async () => true,
      async encryptStringAsync(text) {
        if (keychain.noWriting && isProfile(text)) throw new Error('private');
        return Buffer.from(text);
      },
      async decryptStringAsync(data) {
        const result = data.toString();
        if (keychain.noReading && isProfile(result)) throw new Error('private');
        return { result };
      },
    };
    const { opened, pages } = this;
    return new Theirs({
      directory,
      safeStorage,
      opened: opened.theirs,
      pages: pages.theirs,
    });
  }

  ours(screen) {
    const { keychain, secrets, settings, files, openai } = this;
    const locked = () => fail('host.Locked', { detail: 'private-keychain' });
    const read = (name) =>
      keychain.noReading && secrets.has(name) ? locked() : secrets.get(name);
    let isNewProfile = false;
    const services = {
      net: openai.netFor((why) => fail('host.NoAnswer', why)),
      secrets: {
        get: read,
        getQuietly: read,
        set: (name, text) =>
          keychain.noWriting ? locked() : void secrets.set(name, text),
        remove: (name) => void secrets.delete(name),
      },
      settings: {
        get: (name) => settings.get(name),
        set: (name, text) => void settings.set(name, text),
        remove: (name) => void settings.delete(name),
      },
      files: {
        read: (name) => files.get(name),
        write: (name, data) => void files.set(name, [...data]),
        remove: (name) => void files.delete(name),
      },
      browser: { open: (url) => void this.opened.ours.push(url) },
      visits: {
        listen() {},
        next: () => assert.fail('nobody asks for a visit'),
        answer: (_, { status, headers, body }) =>
          void this.pages.ours.push({
            status,
            headers: Object.fromEntries(headers),
            body,
          }),
      },
      crypto: {
        aesGcmSealInto(key, nonce, scope, text, out) {
          const made = createCipheriv(
            'aes-256-gcm',
            bytesOf(key),
            bytesOf(nonce)
          ).setAAD(bytesOf(scope));
          out.push(...made.update(bytesOf(text)), ...made.final());
          out.push(...made.getAuthTag());
        },
        aesGcmOpenInto(key, nonce, scope, sealed, out) {
          const data = bytesOf(sealed);
          const made = createDecipheriv(
            'aes-256-gcm',
            bytesOf(key),
            bytesOf(nonce)
          )
            .setAAD(bytesOf(scope))
            .setAuthTag(data.subarray(-16));
          try {
            const text = made.update(data.subarray(0, -16));
            out.push(...text, ...made.final());
          } catch {
            fail('crypto.Error', 'AuthFailed');
          }
        },
      },
      signatures: {
        isSigned({ modulus, exponent }, message, signature) {
          const part = (bytes) => Buffer.from(bytes).toString('base64url');
          const key = { kty: 'RSA', n: part(modulus), e: part(exponent) };
          return verify(
            'RSA-SHA256',
            bytesOf(message),
            createPublicKey({ key, format: 'jwk' }),
            bytesOf(signature)
          );
        },
      },
      clock: {
        now: () => (Date.now() - START) * 1e6,
        wall: () => ({ ns: Date.now() * 1e6 }),
        zoneOffset: () => 0,
        sleep() {},
      },
      random: {
        bytes: (size) => {
          const n = Number(size);
          // A new profile has a key for its fixes too, which the original doesn't need.
          if (n === 12 || isNewProfile) {
            isNewProfile = false;
            return Array(n).fill(7);
          }
          isNewProfile = n === 16;
          if (isNewProfile)
            return [...Buffer.from(HOST.replaceAll('-', ''), 'hex')];
          return [...this.drawn.get(n).shift()];
        },
      },
    };
    return new Ours(fast, services, screen, {
      isHeld({ job }) {
        const url = PATHS[job.$];
        return !openai.given && url && openai.isHeld({ url, body: '' });
      },
      patience: () => openai.patience,
    });
  }
  /** The fixes that each version has saved, with the ones first that weren't used for the longest time. */
  fixes() {
    const theirs = this.files.get(join(this.directory, 'chatgpt-fixes.enc'));
    const ours = this.files.get('chatgpt-fixes');
    const profile = JSON.parse(this.secrets.get('chatgpt') ?? '{}');
    return {
      theirs: theirs && JSON.parse(theirs).records,
      ours:
        ours &&
        JSON.parse(openWith(profile.cacheKey, ours)).map(
          ({ key, savedAt, replacement = null, original }) => ({
            key,
            fix: { replacement, original },
            savedAt,
          })
        ),
    };
  }
}
/** Reads the text of a sealed file without asking whom it is for. */
function openWith(key, data) {
  const made = createDecipheriv(
    'aes-256-gcm',
    Buffer.from(key, 'base64url'),
    bytesOf(data.slice(0, 12))
  );
  return made.update(bytesOf(data.slice(12, -16))).toString();
}

/** The jobs of ours that have to wait for an answer sometimes, and what they ask for. */
const PATHS = { Suggest: '/responses', List: '/models', Renew: '/token' };

const settings = (value) => ({ $: 'Settings', _0: value });
const setup = (value) => ({ $: 'Setup', _0: value });
const choose = (on) => ({ $: 'Choose', _0: on });

/** Lets the original do all that it can do now. */
const settle = async () => {
  for (let i = 0; i < 30; i += 1) await new Promise(setImmediate);
};

/** How the browser comes back from the page that was opened, or how somebody else tries to. */
function visitFrom(page) {
  const odd = (usual, rare) => rarely(20 * mood.calm, usual, rare);
  const state = new URL(page).searchParams.get('state');
  const fields = [
    odd(`state=${state}`, [`state=${state}x`, '', `state=${state}&state=x`]),
    odd('code=a%2Fb%2B', ['', 'code=a%20b', 'error=access_denied', 'code=']),
    odd(`client_id=${CLIENT}`, ['client_id=oaiapp_other', 'client_id=x', '']),
    odd('', ['iss=x', 'iss=https%3A%2F%2Fauth.openai.com']),
  ];
  const headers = { host: odd('127.0.0.1:9465', ['localhost:9465', '']) };
  if (!below(40 * mood.calm)) headers['x-forwarded-for'] = '10.0.0.1';
  return { query: `?${fields.filter(Boolean).join('&')}`, headers };
}

class Journey {
  path = [];
  visits = 0;
  documents = 0;
  constructor(t, directory) {
    this.timers = t.mock.timers;
    this.computer = new Computer(directory);
    this.openai = this.computer.openai;
    this.screen = new Screen();
    this.theirs = this.computer.theirs();
    this.ours = this.computer.ours(this.screen);
  }

  /** What the person can do now, and what can happen. */
  choices() {
    const { theirs, openai } = this;
    const button = theirs.button();
    const always = ['edit', 'wait', 'click', 'open', 'restart', 'dismiss'];
    if (openai.waiting.length) always.push(...Array(12).fill('answer'));
    if (this.isTyping) always.push(...Array(8).fill('check'));
    if (theirs.setupWindow() !== undefined)
      return [...always, ...Array(9).fill('leave'), 'switch', 'disconnectNow'];
    if (theirs.settingsWindow())
      return [
        ...always,
        ...['choose', 'choose', 'chooseModel', 'chooseModel', 'save', 'save'],
        ...['save', 'save', 'close', 'close', 'reload', 'disconnect'],
      ];
    if (theirs.settings) return [...always, 'answer', 'answer', 'close'];
    if (theirs.status?.enabled && this.writing) {
      if (this.kind === 'tries')
        return openai.waiting.length
          ? ['answer']
          : [...Array(8).fill('click'), 'wait'];
      if (this.kind === 'writes') return [...always, 'wait', 'wait', 'wait'];
    }
    if (button.isSigningIn)
      return [...always, ...Array(12).fill('visit'), 'lateVisit', 'cancel'];
    if (theirs.status?.connected)
      return [
        ...always,
        ...['click', 'click', 'edit', 'edit', 'wait', 'wait', 'rules'],
        ...['press', 'readOnly', 'lock'],
      ];
    return [...always, ...Array(9).fill('press'), 'pressOther', 'lock'];
  }
  async step() {
    const name = pick(this.choices());
    this.path.push(name);
    this.openai.newStep();
    await this[name]();
  }
  /** What the person does, in the original and then in ours. */
  async both(theirs, ours) {
    theirs(this.theirs);
    await settle();
    await settle();
    await this.repeat();
    ours(this.ours);
    await this.compare();
  }
  /** Lets the time pass after which the original tries again to end a session. */
  async repeat() {
    const isSent = ({ url }) => url.endsWith('/revoke');
    for (const ms of [300, 900]) {
      if (!this.openai.asked.theirs.some(isSent)) return;
      this.timers.tick(ms);
      await settle();
    }
  }
  /** Lets time pass. Ours says when it wants to do something, and the original has to agree. */
  async pass(ms) {
    const { openai } = this;
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const due = this.ours.due();
      const at = Math.min(due, end);
      const isLooking = this.ours.timers.has('chatgpt sign-in');
      if (!isLooking && at - 1 > Date.now()) {
        this.timers.tick(at - 1 - Date.now());
        await settle();
        await this.compare();
      }
      this.timers.tick(at - Date.now());
      await settle();
      this.ours.ring();
      // The network gives up by itself.
      for (const one of this.ours.late()) {
        openai.given = LATE;
        this.ours.letGo(one.job.$);
      }
      if (!isLooking) await this.compare();
    }
    await this.compare();
  }

  press() {
    const { isBusy, isSigningIn } = this.theirs.button();
    if (isBusy || isSigningIn) return;
    return this.both(
      (t) => t.press(),
      (o) => o.tell('Press')
    );
  }
  pressOther = () =>
    this.theirs.button().lastAccount
      ? this.both(
          (t) => t.pressOther(),
          (o) => o.tell('PressOther')
        )
      : this.press();
  cancel = () =>
    this.both(
      (t) => t.end(),
      (o) => o.tell('Cancel')
    );
  async visit(ms = 1000) {
    const { query, headers } = visitFrom(this.computer.opened.theirs.at(-1));
    const visit = {
      id: (this.visits += 1),
      method: 'GET',
      path: '/auth/callback',
      query: query.slice(1),
      headers: Object.entries(headers),
      body: '',
    };
    await this.theirs.visit({ query, headers });
    await settle();
    this.ours.tell({ $: 'Done', _0: { $: 'Visited', _0: visit } });
    if (this.ours.timers.has('chatgpt sign-in')) return this.pass(ms);
    // Ours shows at once what came of it. The page of the original looks for it each second.
    this.timers.tick(ms);
    await settle();
    await this.compare();
  }
  async lateVisit() {
    await this.pass(599_999 - below(2));
    if (this.theirs.status.pending) await this.visit();
  }

  leave = () =>
    this.both(
      (t) => t.leave(),
      (o) => o.tell(setup('Leave'))
    );
  switch() {
    const isOn = !this.theirs.setup.on;
    return this.both(
      (t) => t.setUp(isOn),
      (o) => o.tell(setup(choose(isOn)))
    );
  }
  disconnectNow = () => this.leaveWith((t) => t.end(), setup('Disconnect'));
  disconnect = () =>
    this.leaveWith((t) => t.disconnect(), settings('Disconnect'));
  leaveWith(theirs, msg) {
    return this.both(
      async (t) => {
        theirs(t);
        // When this can't be saved, the original shows that the account has gone when it asks for it next.
        if (this.computer.keychain.noWriting) {
          await settle();
          t.refresh();
        }
      },
      (o) => o.tell(msg)
    );
  }

  choose() {
    const enabled = !this.theirs.choice.enabled;
    return this.both(
      (t) => t.choose({ enabled }),
      (o) => o.tell(settings(choose(enabled)))
    );
  }
  chooseModel() {
    const { models = [] } = this.theirs.settingsWindow();
    const model = pick(['', 'gone', ...models.map(({ id }) => id)]);
    return this.both(
      (t) => t.choose({ model }),
      (o) => o.tell(settings({ $: 'ChooseModel', _0: model }))
    );
  }
  save = () =>
    this.both(
      (t) => t.save(),
      (o) => o.tell(settings('Save'))
    );
  close = () =>
    this.both(
      (t) => t.closeSettings(),
      (o) => o.tell(settings('Close'))
    );
  reload = () =>
    this.theirs.settingsWindow().models
      ? this.close()
      : this.both(
          (t) => t.reload(),
          (o) => o.tell(settings('Reload'))
        );
  /** Says what is on the screen, unless the checks aren't through with it. */
  show() {
    this.screen.show(this.writing);
    this.isTyping = false;
    return this.both(
      (t) => t.show({ ...this.writing }),
      (o) => o.tell({ $: 'Report', _0: this.screen.report() })
    );
  }
  tellDocument(canFix) {
    const document = String(this.documents);
    return this.both(
      (t) => {
        t.canFix = canFix;
        t.open();
      },
      (o) => o.tell({ $: 'Open', document, canFix })
    );
  }
  async open() {
    this.documents += 1;
    this.writing = new Writing(below(6) === 0);
    this.isTyping = true;
    this.screen.close();
    await this.tellDocument(true);
    await this.show();
  }
  async readOnly() {
    if (!this.writing) return;
    this.isTyping = true;
    this.screen.close();
    await this.tellDocument(!this.theirs.canFix);
    await this.show();
  }
  async edit() {
    if (!this.writing) return this.open();
    this.writing.edit();
    await this.type();
  }
  async rules() {
    if (!this.writing) return this.open();
    this.writing.adjust();
    await this.type();
  }
  async type() {
    this.isTyping = true;
    this.screen.close();
    await this.both(
      (t) => t.edit(),
      (o) => o.tell('Edit')
    );
    if (below(3)) await this.check();
  }
  check() {
    this.writing.check();
    return this.show();
  }
  dismiss() {
    if (!this.writing || this.isTyping) return;
    this.writing.dismiss();
    return this.show();
  }
  click() {
    const issues = this.writing?.issues ?? [];
    if (!issues.length) return this.wait();
    const mark = below(issues.length);
    return this.both(
      (t) => t.want(issues[mark]),
      (o) => o.tell({ $: 'Want', _0: mark })
    );
  }

  /** OpenAI answers a request that has waited. */
  async answer() {
    const { openai } = this;
    if (!openai.waiting.length) return this.wait();
    const { request } = pick(openai.waiting);
    const kind = Object.keys(PATHS).find((name) =>
      request.url.endsWith(PATHS[name])
    );
    const reply = replyTo(request, this.kind === 'tries');
    const answered = openai.waiting.filter(
      (one) => one.request.url === request.url
    );
    openai.waiting = openai.waiting.filter((one) => !answered.includes(one));
    for (const { resolve } of answered) resolve(reply);
    await settle();
    await this.repeat();
    for (const _ of answered) {
      openai.given = reply;
      this.ours.letGo(kind);
    }
    await this.compare();
  }
  wait = () =>
    this.pass(
      this.kind === 'tries'
        ? 200
        : pick([0, 1, 300, 900, 2000, 5000, 9000, 31_000, 130_000, 3_500_000])
    );
  async lock() {
    const { keychain } = this.computer;
    keychain.noWriting = !keychain.noWriting && below(2) === 0;
    keychain.noReading = !keychain.noReading && below(2) === 0;
  }
  async restart() {
    const { keychain, settings } = this.computer;
    // Ours reads quietly at the start and leaves the button as it is. The original may ask for a password there, and
    // takes a refusal for the end of the connection.
    if (settings.get('chatgpt') === 'active') keychain.noReading = false;
    this.theirs.close();
    await settle();
    this.openai.waiting = [];
    const { canFix } = this.theirs;
    this.theirs = this.computer.theirs();
    this.screen.close();
    await settle();
    this.ours = this.computer.ours(this.screen);
    if (!this.writing) return this.compare();
    await this.tellDocument(canFix);
    await this.check();
  }

  async compare() {
    const { openai, computer } = this;
    await settle();
    assert.deepEqual(openai.asked.ours, openai.asked.theirs);
    const { ours, theirs } = this.seen(computer);
    assert.deepEqual(plain(ours), plain(theirs));
  }
  seen(computer) {
    const { theirs, ours, openai, screen } = this;
    const issues = screen.doc ? screen.issues : [];
    const kept = theirs.kept();
    const fixes = computer.fixes();
    const profile = computer.secrets.get('chatgpt');
    const sent = (path) =>
      openai.waiting.filter(({ request }) => request.url.endsWith(path));
    const started = (name) => ours.jobs.filter(({ job }) => job.$ === name);
    // Ours finds saved fixes at once, and the original after the new tokens.
    const marks = sent('/token').length ? [] : [...issues.keys()];
    return {
      theirs: {
        button: theirs.button(),
        setup: theirs.setupWindow(),
        settings: theirs.settingsWindow(),
        email: theirs.email(),
        cards: marks.map((id) => cardOf(theirs.cards.get(issues[id])?.fix)),
        waiting: Object.values(PATHS).map((path) => sent(path).length),
        opened: computer.opened.theirs,
        pages: computer.pages.theirs.map(pageOf),
        profile: kept.profile,
        hint: kept.hint,
        fixes: fixes.theirs,
      },
      ours: {
        button: fast.button(ours.state),
        setup: fast.setupWindow(ours.state),
        settings: fast.settingsWindow(ours.state),
        email: fast.email(ours.state),
        cards: marks.map((id) => cardFor(fast.card(ours.state, id))),
        waiting: Object.keys(PATHS).map((name) => started(name).length),
        opened: computer.opened.ours,
        pages: computer.pages.ours.map(pageOf),
        profile: profile && {
          ...JSON.parse(profile),
          cacheKey: undefined,
        },
        hint: computer.settings.get('chatgpt'),
        fixes: fixes.ours,
      },
    };
  }
}
/** What a card says, without what the fix is. */
const nameOf = (card) =>
  card?.error ?? (card?.replacement === undefined ? `${card}` : 'a fix');
function cardFor(card) {
  if (card?.$ === 'Fix') return card.draft;
  return card?.$ === 'Failed' ? { error: fast.textOf(card._0) } : card;
}
/** What a page says, without the text that is written in another way. */
function pageOf({ status, headers, body }) {
  const { 'content-security-policy': policy, ...others } = headers;
  const [, nonce] = /'nonce-([^']+)'/.exec(policy) ?? [];
  if (!nonce) return { status, headers, body };
  assert.ok(body.includes(nonce), 'the page has its nonce');
  return {
    status,
    headers: others,
    policy: policy.replace(nonce, ''),
    nonce: Buffer.from(nonce, 'base64').toString('hex'),
    says: /ChatGPT connected|ChatGPT didn’t connect/.exec(body)?.[0],
  };
}
/** Without what is `undefined`, `null` or `false`, and in any order. */
const plain = (value) =>
  JSON.parse(
    JSON.stringify(value, (_, v) =>
      v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort())
        : (v ?? undefined) || (v === false ? undefined : v)
    )
  );

/** Files that are as fast as the rest, so that nothing has to wait for the disk. */
function mockFiles(t, files) {
  const get = (path) => {
    if (files().has(path)) return files().get(path);
    throw Object.assign(new Error('private-path'), { code: 'ENOENT' });
  };
  const fake = {
    stat: async (path) => ({ isFile: () => true, size: get(path).length }),
    readFile: async (path) => get(path),
    open: async (path) => ({
      writeFile: async (data) => void files().set(path, data),
      close: async () => {},
    }),
    rename: async (from, to) => {
      files().set(to, get(from));
      files().delete(from);
    },
    unlink: async (path) => {
      get(path);
      files().delete(path);
    },
  };
  for (const [name, work] of Object.entries(fake))
    t.mock.method(fs, name, work);
}

test('the same happens to an account', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'chatgpt-'));
  t.after(() => rmSync(directory, { recursive: true }));
  let journey;
  mockFiles(t, () => journey.computer.files);
  t.mock.method(crypto, 'randomBytes', (n) => journey.computer.draw(n));
  t.mock.method(crypto, 'randomUUID', () => HOST);
  syncBuiltinESMExports();
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: START });
  t.mock.method(performance, 'now', () => Date.now() - START);
  t.mock.method(AbortSignal, 'timeout', (ms) => {
    const late = new AbortController();
    const why = new DOMException('Late', 'TimeoutError');
    setTimeout(() => late.abort(why), ms);
    return late.signal;
  });
  t.mock.method(globalThis, 'fetch', (url, options) =>
    url === '/chatgpt'
      ? Theirs.current.answer(options)
      : journey.openai.fetch(url, options)
  );
  const seen = {};
  const count = (name) => (seen[name] = (seen[name] ?? 0) + 1);
  // All that can happen has to happen, or this compares nothing.
  const isEnough = () =>
    Object.keys(seen).length > 14 &&
    seen['a fix'] > 10 &&
    seen.Reviewing > 5 &&
    seen['chatgpt room'] > 0;
  for (let round = 0; round < 12 || (!isEnough() && round < 60); round += 1) {
    journey = new Journey(t, directory);
    // Somebody tries again and again what doesn't work, or writes without thinking of the account.
    journey.kind = pick(
      round % 6 ? ['does all', 'writes', 'writes'] : ['tries']
    );
    mood.calm = journey.kind === 'does all' ? pick([1, 4, 16]) : 30;
    try {
      await journey.open();
      for (let i = 0; i < (journey.kind === 'tries' ? 90 : 45); i += 1) {
        await journey.step();
        const { button, cards } = journey.seen(journey.computer).theirs;
        count(button.error || button.label);
        for (const one of new Set(cards.map(nameOf))) count(one);
        for (const name of journey.ours.timers.keys()) count(name);
      }
    } catch (error) {
      console.log(`seed ${seed}, round ${round}: ${journey.path.join(', ')}`);
      throw error;
    }
    journey.theirs.close();
    await settle();
  }
  t.diagnostic(JSON.stringify(seen));
  assert.ok(isEnough(), `seed ${seed}: ${JSON.stringify(seen)}`);
});
