// Random journeys with an account in both versions: signing in, settings, fixes, signing out, loading the window again and
// starting again, while OpenAI and the keychain do as they like. Somebody uses what the screens show, the same in both.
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
import { plain as markup } from '../../../test/html.mjs';
import { Computer, LOCKED, PATHS } from './computer.mjs';
import { CLIENT, LATE, isRevoke, mood, replyTo } from './openai.mjs';
import { blood } from './ours.mjs';
import { settle } from './world.mjs';

/** How often somebody uses a control, compared with the others. */
const WISHES = {
  [workspace.connectChatGPT]: 9,
  [workspace.done]: 9,
  [t.save]: 6,
};
/** Settings that can't show the models are rare, and leaving ChatGPT from there would hardly ever happen. */
const wishesAmong = (controls) =>
  controls.includes(t.reload) ? { ...WISHES, [t.disconnect]: 9 } : WISHES;
/** The controls that begin with what is secret, once the app has read it. */
const SECRETS = [workspace.connectChatGPT, t.another, workspace.done, t.save];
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

/** Lets the original ask for the account, as it does now and then. It says nothing when that fails. */
const askAgain = ({ account }) => void account.refresh().catch(() => {});

export class Journey {
  path = [];
  visits = 0;
  documents = 0;
  /** Whether somebody has loaded the window again at any time so far. */
  hasReloaded = false;
  /**
   * `kind` says what somebody does most: tries again and again what doesn't work, writes, decides about the account, or does
   * all there is.
   */
  constructor(timers, directory, kind) {
    this.timers = timers;
    this.kind = kind;
    this.computer = new Computer(directory);
    this.openai = this.computer.openai;
    this.screen = new Screen();
    // Only a Mac tells builds apart.
    this.builds = below(4) ? ['x', 'y'] : [''];
  }
  /** Starts the app in both versions. */
  async start() {
    const build = pick(this.builds);
    this.theirs = this.computer.theirs(build);
    await settle();
    this.ours = this.computer.ours(this.screen, build);
    await this.ours.tell('Start');
  }

  /** What somebody can do now, and what can happen. */
  choices() {
    const { openai } = this;
    const { status } = this.theirs.account;
    const html = this.theirs.page.html();
    const isInDialog = html.includes('<dialog');
    const isLoading = html.includes(`title="${t.loading}"`);
    const shown = this.theirs.page.controls();
    const wishes = wishesAmong(shown);
    const controls = shown.flatMap((press) =>
      times(wishes[press] ?? 1, { press })
    );
    // The original tries again by its own clock to end a session, and ours does that itself.
    if (this.isSigningOut()) return ['answer', 'answer', 'reload'];
    // The document would have to wait for the system too. The original then asks for fixes that nobody wants any more, and
    // takes another press for a second sign-in.
    if (this.isLocked()) {
      const others = controls.filter(({ press }) => press !== t.another);
      return [
        ...times(4, 'permit'),
        ...['lock', 'restart', 'reload'],
        ...(isInDialog ? [...others, 'leave'] : this.isUnknown() ? [] : others),
      ];
    }
    if (this.isUnknown()) return ['answer', 'answer', 'reload', 'restart'];
    if (this.kind === 'decides' && status?.connected) {
      if (isLoading) return [...times(3, 'answer'), 'giveUp'];
      const ways = isInDialog ? ['leave', 'lock'] : ['restart', 'lock'];
      ways.push('reload');
      return [...controls, ...controls, ...ways];
    }
    const always = [
      ...'edit wait want open restart reload dismiss'.split(' '),
      ...times(openai.waiting.length ? 12 : 0, 'answer'),
      ...times(this.isTyping ? 8 : 0, 'check'),
      ...controls,
    ];
    if (isInDialog) return [...always, 'leave'];
    if (isLoading) return [...always, 'answer', 'answer', 'giveUp'];
    if (status?.enabled && this.writing) {
      if (this.kind === 'tries')
        return openai.waiting.length
          ? ['answer']
          : [...times(12, 'want'), 'wait', 'reload'];
      if (this.kind === 'writes') return [...always, 'wait', 'wait', 'wait'];
    }
    if (status?.pending) return [...always, ...times(12, 'visit'), 'lateVisit'];
    if (!status?.connected) return [...always, 'lock'];
    const more = ['want', 'want', 'edit', 'edit', 'wait', 'wait', 'rules'];
    return [...always, ...more, 'readOnly', 'lock'];
  }
  async step() {
    const choice = pick(this.choices());
    const { press } = choice;
    this.path.push(press ?? choice);
    const { keychain } = this.computer;
    // When an end can't be saved, only ours still waits for OpenAI.
    this.openai.newStep(press === t.disconnect && !keychain.noWriting);
    if (press) await this.press(press);
    else await this[choice]();
  }
  /** Whether the system asks somebody about what is secret. */
  isLocked = () => this.computer.keychain.waiting.length > 0;
  /**
   * Whether the original doesn't know yet who is signed in, because the system asks, or a window that has gone still works
   * on the account. Ours shows what it knew before.
   */
  isUnknown = () => !this.theirs.account.status;
  /** Whether somebody signs out who has to wait for OpenAI. */
  isSigningOut = () =>
    this.openai.waiting.some(({ request }) => isRevoke(request));
  async end() {
    if (this.isSigningOut()) await this.answer();
    this.theirs.close();
    await settle();
  }

  /** What happens, in the original and then in ours. */
  async both(theirs, ours) {
    // Only one may wait for calm at a time, or each keeps the other waiting.
    await theirs(this.theirs);
    await settle();
    await this.repeat();
    await ours(this.ours);
    await this.compare();
  }
  /** Lets the time pass after which the original tries again to end a session. */
  async repeat() {
    const { asked, holds } = this.openai;
    for (const ms of [300, 900]) {
      if (!asked.theirs.some(isRevoke) || holds.includes('/revoke')) return;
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
      await this.ours.ring();
      // The network gives up by itself.
      for (const one of this.ours.late()) {
        openai.given = LATE;
        await this.ours.letGo(one.job.$);
      }
      if (!isLooking) await this.compare();
    }
    await this.compare();
  }

  /** Somebody presses a button, a switch or a choice. */
  async press(name) {
    const { keychain } = this.computer;
    const isFirst = this.theirs.account.status?.deferred;
    keychain.asks = (isFirst || SECRETS.includes(name)) && below(3) === 0;
    await this.both(
      async (theirs) => {
        theirs.page.press(name);
        // When an end can't be saved, the original shows that the account has gone when it asks for it next.
        if (name !== t.disconnect || !keychain.noWriting) return;
        await settle();
        askAgain(theirs);
      },
      (ours) => ours.press(name)
    );
    keychain.asks = false;
  }
  /** Somebody answers the question of the system. */
  permit = () =>
    this.both(
      () => this.computer.keychain.waiting.shift()(),
      (ours) => ours.letGo(...LOCKED)
    );
  /** Somebody presses Escape in a dialog. */
  leave = () =>
    this.both(
      (theirs) => theirs.page.dismiss(),
      (ours) => ours.dismiss()
    );
  /** Somebody doesn't wait for the settings any longer. */
  giveUp() {
    this.hasGivenUp = true;
    return this.both(
      (theirs) => theirs.page.pressKey(t.settings, 'Escape'),
      (ours) => ours.pressKey(t.settings, 'Escape')
    );
  }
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
    await this.ours.tell({ $: 'Done', _0: { $: 'Visited', _0: visit } });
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
    // Nobody waits for the settings any more, for which the session was to be renewed. If it is over, the original shows that
    // when it asks for the account next, and ours at once.
    if (this.hasGivenUp && kind === 'Renew') {
      this.hasGivenUp = false;
      askAgain(this.theirs);
      await settle();
    }
    await this.repeat();
    for (const _ of answered) {
      openai.given = reply;
      await this.ours.letGo(kind);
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
    this.theirs.close();
    await settle();
    this.openai.waiting = [];
    const { keychain } = this.computer;
    keychain.waiting = [];
    await this.showAgain(async () => {
      keychain.asks = below(3) === 0;
      await this.start();
      keychain.asks = false;
      await this.compare();
    });
  }
  /** Somebody loads the window again. What is done for the account goes on to its end. */
  reload() {
    this.hasGivenUp = false;
    this.hasReloaded = true;
    return this.showAgain(() =>
      this.both(
        (theirs) => theirs.reload(),
        (ours) => ours.reload()
      )
    );
  }
  /** Opens a window, and the same document there. */
  async showAgain(open) {
    const { canFix } = this.theirs;
    this.screen.close();
    await open();
    if (!this.writing) return;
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
    const isUnknown = this.isUnknown();
    const issues = screen.doc ? screen.issues : [];
    const kept = theirs.kept();
    const fixes = computer.fixes();
    const profile = computer.secrets.get('chatgpt');
    const sent = (path) =>
      openai.waiting.filter(({ request }) => request.url.endsWith(path));
    const started = (name) =>
      [...ours.orphans, ...ours.jobs].filter(
        (one) => one.job.$ === name && one.isStarted
      );
    // Ours reads them again, and then doesn't know which ones were used since they were written. So it writes them in another
    // order from then on.
    const inOrder = (all) =>
      this.hasReloaded
        ? all?.toSorted((a, b) => (a.key < b.key ? -1 : 1))
        : all;
    // Ours finds saved fixes at once, and the original after the new tokens. Who signs out loses them at once in ours, and
    // in the original once OpenAI has answered.
    const isLater = sent('/token').length || sent('/revoke').length;
    const marks = isLater ? [] : [...issues.keys()];
    return {
      theirs: {
        html: isUnknown ? '' : theirs.page.html(),
        controls: isUnknown ? [] : theirs.page.controls(),
        cards: marks.map((id) => cardOf(theirs.cards.get(issues[id])?.fix)),
        waiting: Object.values(PATHS).map((path) => sent(path).length),
        isLocked: this.isLocked(),
        opened: computer.opened.theirs,
        pages: computer.pages.theirs.map(pageOf),
        profile: kept.profile,
        hint: kept.hint,
        fixes: inOrder(fixes.theirs),
      },
      ours: {
        html: isUnknown ? '' : ours.html(),
        controls: isUnknown ? [] : ours.controls(),
        cards: marks.map((id) => cardFor(blood.card(ours.state, id))),
        waiting: Object.keys(PATHS).map((name) => started(name).length),
        isLocked: LOCKED.some((name) => started(name).length > 0),
        opened: computer.opened.ours,
        pages: computer.pages.ours.map(pageOf),
        profile: profile && without(JSON.parse(profile), 'cacheKey', 'build'),
        hint: ours.build ? computer.settings.get('chatgpt') : undefined,
        fixes: inOrder(fixes.ours),
      },
    };
  }
}

const without = (object, ...names) =>
  Object.fromEntries(
    Object.entries(object).filter(([name]) => !names.includes(name))
  );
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
