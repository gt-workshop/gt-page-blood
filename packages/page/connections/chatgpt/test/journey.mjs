// Random journeys with an account in both versions: signing in, settings, fixes, signing out and starting again, while
// OpenAI and the keychain do as they like. Somebody uses what the screens show, the same in both.
import assert from 'node:assert/strict';
import {
  chatGPTAccount as t,
  workspace,
} from '../../../../../apps/page/src/workspace/messages.en-US.ts';
import {
  Screen,
  Writing,
  cardOf,
} from '../../../../chatgpt/test/documents.mjs';
import { below, pick, rarely } from '../../../../chatgpt/test/random.mjs';
import { click, escape } from '../../../test/components.mjs';
import { markup } from '../../../test/markup.mjs';
import { Computer, PATHS } from './computer.mjs';
import { CLIENT, LATE, mood, replyTo } from './openai.mjs';
import { blood } from './ours.mjs';
import { settle } from './world.mjs';

/** How often somebody uses a control, compared with the others. */
const WISHES = {
  [workspace.connectChatGPT]: 9,
  [workspace.done]: 9,
  [t.save]: 6,
};
const times = (n, what) => Array(n).fill(what);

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

export class Journey {
  path = [];
  visits = 0;
  documents = 0;
  /** `kind` says what somebody does most: tries again and again what doesn't work, writes, or does all there is. */
  constructor(timers, directory, kind) {
    this.timers = timers;
    this.kind = kind;
    this.computer = new Computer(directory);
    this.openai = this.computer.openai;
    this.screen = new Screen();
    this.theirs = this.computer.theirs();
    this.ours = this.computer.ours(this.screen);
  }

  /** The controls that somebody can reach, by their numbers. A dialog covers all that is behind it. */
  controls() {
    const all = this.theirs.page.controls().map((one, at) => ({ ...one, at }));
    const { dialog } = all.at(-1);
    return all.filter((one) => one.dialog === dialog);
  }
  /** What somebody can do now, and what can happen. */
  choices() {
    const { openai } = this;
    const { status } = this.theirs.account;
    const controls = this.controls();
    const always = [
      ...['edit', 'wait', 'want', 'open', 'restart', 'dismiss'],
      ...times(openai.waiting.length ? 12 : 0, 'answer'),
      ...times(this.isTyping ? 8 : 0, 'check'),
      ...controls.flatMap(({ name, at }) => times(WISHES[name] ?? 1, at)),
    ];
    if (controls[0].dialog) return [...always, 'escape'];
    if (controls[0].props.title === t.loading)
      return [...always, 'answer', 'answer', 'escape'];
    if (status?.enabled && this.writing) {
      if (this.kind === 'tries')
        return openai.waiting.length
          ? ['answer']
          : [...times(8, 'want'), 'wait'];
      if (this.kind === 'writes') return [...always, 'wait', 'wait', 'wait'];
    }
    if (status?.pending) return [...always, ...times(12, 'visit'), 'lateVisit'];
    if (!status?.connected) return [...always, 'lock'];
    const more = ['want', 'want', 'edit', 'edit', 'wait', 'wait', 'rules'];
    return [...always, ...more, 'readOnly', 'lock'];
  }
  async step() {
    const choice = pick(this.choices());
    this.openai.newStep();
    if (typeof choice === 'string') {
      this.path.push(choice);
      await this[choice]();
    } else await this.use(choice);
  }

  /** What happens, in the original and then in ours. */
  async both(theirs, ours) {
    theirs(this.theirs);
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

  /** Somebody clicks on the control with this number. */
  use(at) {
    const control = this.theirs.page.controls()[at];
    this.path.push(control.name);
    return this.both(
      async (theirs) => {
        click(control);
        // When an end can't be saved, the original shows that the account has gone when it asks for it next.
        if (control.name !== t.disconnect) return;
        if (!this.computer.keychain.noWriting) return;
        await settle();
        theirs.account.refresh();
      },
      (ours) => ours.click(at)
    );
  }
  escape = () =>
    this.both(
      () => escape(this.controls()[0]),
      (ours) => ours.escape()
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
    if (this.theirs.account.status.pending) await this.visit();
  }

  /** Says what is on the screen, unless the checks aren't through with it. */
  show() {
    this.screen.show(this.writing);
    this.isTyping = false;
    return this.both(
      (theirs) => theirs.show({ ...this.writing }),
      (ours) => ours.tell({ $: 'Report', _0: this.screen.report() })
    );
  }
  tellDocument(canFix) {
    const document = String(this.documents);
    return this.both(
      (theirs) => {
        theirs.canFix = canFix;
        theirs.open();
      },
      (ours) => ours.tell({ $: 'Open', document, canFix })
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
      (theirs) => theirs.edit(),
      (ours) => ours.tell('Edit')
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
  /** Somebody asks for the fix of a comment. */
  want() {
    const issues = this.writing?.issues ?? [];
    if (!issues.length) return this.wait();
    const mark = below(issues.length);
    return this.both(
      (theirs) => theirs.want(issues[mark]),
      (ours) => ours.tell({ $: 'Want', _0: mark })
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
    await settle();
    const { asked } = this.openai;
    assert.deepEqual(asked.ours, asked.theirs);
    const { ours, theirs } = this.seen();
    assert.equal(markup(ours.html), markup(theirs.html));
    assert.deepEqual(plain(ours), plain(theirs));
  }
  seen() {
    const { theirs, ours, openai, screen, computer } = this;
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
        html: theirs.page.html(),
        cards: marks.map((id) => cardOf(theirs.cards.get(issues[id])?.fix)),
        waiting: Object.values(PATHS).map((path) => sent(path).length),
        opened: computer.opened.theirs,
        pages: computer.pages.theirs.map(pageOf),
        profile: kept.profile,
        hint: kept.hint,
        fixes: fixes.theirs,
      },
      ours: {
        html: ours.html(),
        cards: marks.map((id) => cardFor(blood.card(ours.state, id))),
        waiting: Object.keys(PATHS).map((name) => started(name).length),
        opened: computer.opened.ours,
        pages: computer.pages.ours.map(pageOf),
        profile: profile && { ...JSON.parse(profile), cacheKey: undefined },
        hint: computer.settings.get('chatgpt'),
        fixes: fixes.ours,
      },
    };
  }
}

function cardFor(card) {
  if (card?.$ === 'Fix') return card.draft;
  return card?.$ === 'Failed' ? { error: blood.textOf(card._0) } : card;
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
/** Without the markup, which is compared by itself, and without what is `undefined`, `null` or `false`, in any order. */
const plain = ({ html: _, ...all }) =>
  JSON.parse(
    JSON.stringify(all, (_, v) =>
      v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort())
        : (v ?? undefined) || (v === false ? undefined : v)
    )
  );
