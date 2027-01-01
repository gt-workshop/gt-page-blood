// Random sessions with checks that take time, played by two versions of gt-grader side by side. Both get the same edits,
// and the same answers to what they ask. They have to ask, stop and say the same, in the same order. `compare-grader.mjs`
// plays them.

const SENTENCES = [
  'The report was quickly reviewed.',
  'It is sent to us.',
  'We really like it.',
  'Nobody knows why this happened, although many asked.',
  'Yes.',
  'The committee utilized a number of methods.',
  'We like it.',
];
/** Ranges that a program chooses itself. */
const ownScope = ({ sentences }) =>
  sentences
    .filter((_, i) => i % 2 === 0)
    .map(({ start, end }) => ({ start, end }));

/** The settings of a session, and what happens in it. All of it is plain data, so that a game can be shown and cut. */
function makeGame(roll) {
  const one = (...list) => list[roll(list.length)];
  const some = (from, to, make) =>
    Array.from({ length: from + roll(to - from + 1) }, (_, i) => make(i));
  const text = () =>
    some(1, 5, () => one(...SENTENCES) + one(' ', ' ', '\n')).join('');
  const checks = some(1, 4, (i) => ({
    name: `check-${i}`,
    scope: one('sentence', 'sentence', 'word', 'paragraph', 'document', 'own'),
    isSync: roll(6) === 0,
    batchSize: one(undefined, undefined, 2, 4),
    concurrency: one(undefined, undefined, 1, 2),
    debounce: one(undefined, undefined, undefined, 5),
    cache: one(undefined, undefined, undefined, undefined, false),
    hasVersions: roll(5) === 0,
  }));
  const steps = {
    update: () => [text()],
    updateOpaque: () => [text(), roll(40), 1 + roll(20)],
    apply: () => [roll(200), roll(20), one('', text().slice(0, roll(30)))],
    answer: () => [
      roll(100),
      one('finds', 'finds', 'finds nothing', 'fails', 'is wrong'),
    ],
    flush: () => [],
    retryFailed: () => [],
    newVersion: () => [one(...checks).name],
    wait: () => [one(1, 3, 7)],
  };
  const often = { update: 3, apply: 4, answer: 8, wait: 4 };
  const bag = Object.keys(steps).flatMap((name) =>
    Array(often[name] ?? 1).fill(name)
  );
  return {
    concurrency: one(1, 2, 3, 8),
    // All or nothing, because the two versions guess the size of a result in their own ways.
    historyBytes: one(0, 1e9),
    scoreNeeds: one(
      undefined,
      undefined,
      checks.filter(({ isSync }) => !isSync && roll(2)).map(({ name }) => name)
    ),
    checks,
    steps: [
      ['update', text()],
      ...some(20, 40, () => {
        const name = one(...bag);
        return [name, ...steps[name]()];
      }),
      ['dispose'],
    ],
  };
}

/** Timers that only go off when a game lets time pass. They take the place of the real ones until `stop`. */
function makeClock() {
  const { setTimeout, clearTimeout } = globalThis;
  const timers = new Set();
  let now = 0;
  globalThis.setTimeout = (run, ms = 0) => {
    const timer = { at: now + Math.max(1, ms), run };
    timers.add(timer);
    return timer;
  };
  globalThis.clearTimeout = (timer) => void timers.delete(timer);
  return {
    async pass(ms) {
      const end = now + ms;
      for (;;) {
        const [next] = [...timers]
          .filter(({ at }) => at <= end)
          .sort((a, b) => a.at - b.at);
        if (!next) break;
        timers.delete(next);
        now = next.at;
        next.run();
        await calm();
      }
      now = end;
    },
    stop: () => Object.assign(globalThis, { setTimeout, clearTimeout }),
  };
}

/** Waits until every promise that can go on has done so. */
const calm = () => new Promise((done) => setImmediate(done));

/** A session of one version, with all it has asked, stopped and said so far, and the questions without an answer. */
class Player {
  log = [];
  questions = [];
  #count = 0;

  constructor({ Grader }, game, versions) {
    const plugins = game.checks.map((check) => this.#plugin(check, versions));
    const { concurrency, historyBytes, scoreNeeds } = game;
    const dependsOn = scoreNeeds?.filter((needed) =>
      plugins.some(({ name }) => name === needed)
    );
    const document = ({ issues }) => Math.min(18, 1 + issues.length);
    this.session = new Grader({
      plugins,
      ...(dependsOn && { scoring: { dependsOn, document } }),
    }).createSession({ concurrency, historyBytes });
    this.session.subscribe((snapshot) => this.log.push({ says: snapshot }));
  }

  #plugin({ scope, isSync, batchSize, hasVersions, ...rest }, versions) {
    const { name } = rest;
    const plugin = {
      ...rest,
      scope: scope === 'own' ? ownScope : scope,
      mode: isSync ? 'sync' : 'async',
    };
    if (hasVersions)
      Object.defineProperty(plugin, 'cacheVersion', {
        enumerable: true,
        get: () => String(versions[name] ?? 0),
      });
    if (isSync)
      return { ...plugin, run: ({ text }) => found(text, text.length % 3) };
    if (!batchSize)
      plugin.run = async ({ text, signal }) =>
        (await this.#ask(name, [text], signal))[0];
    else
      Object.assign(plugin, {
        batchSize,
        runBatch: ({ texts, signal }) => this.#ask(name, [...texts], signal),
      });
    return plugin;
  }

  #ask(name, texts, signal) {
    const question = ++this.#count;
    this.log.push({ question, name, texts });
    signal.addEventListener('abort', () => this.log.push({ stops: question }));
    return new Promise((resolve, reject) =>
      this.questions.push({ texts, resolve, reject })
    );
  }

  /** Does a step, and notes what the session says to it. */
  act([name, ...args]) {
    try {
      const said = this[name]
        ? this[name](...args)
        : this.session[name](...args);
      this.log.push({ gives: said });
    } catch (error) {
      this.log.push({ throws: String(error) });
    }
  }

  updateOpaque(text, start, length) {
    const end = Math.min(text.length, start + length);
    return this.session.update(text, {
      opaque: start < end ? [{ start, end }] : [],
    });
  }

  flush() {
    this.session.flush().then(
      (snapshot) => this.log.push({ flushed: snapshot }),
      (error) => this.log.push({ notFlushed: String(error) })
    );
  }

  answer(which, how) {
    const at = which % this.questions.length;
    const [question] = this.questions.splice(at, 1);
    if (how === 'fails') question?.reject(new Error('No luck'));
    else if (how === 'is wrong') question?.resolve([]);
    else
      question?.resolve(
        question.texts.map((text) => found(text, how === 'finds' ? 5 : 0))
      );
  }
}

/** One finding of this length at the start of a text, or none. */
const found = (text, length) =>
  length
    ? [
        {
          type: 'found',
          range: { start: 0, end: Math.min(text.length, length) },
        },
      ]
    : [];

/** Plays a game, and gives the first thing in which the versions differ. */
async function play(versions, game) {
  const clock = makeClock();
  const lost = [];
  const lose = (error) => lost.push(String(error));
  process.on('unhandledRejection', lose);
  const checkVersions = {};
  let text = '';
  try {
    const players = versions.map((one) => new Player(one, game, checkVersions));
    for (const [name, ...args] of game.steps) {
      let step = [name, ...args];
      if (name === 'wait') await clock.pass(args[0]);
      else if (name === 'newVersion')
        checkVersions[args[0]] = (checkVersions[args[0]] ?? 0) + 1;
      else {
        if (name.startsWith('update')) text = args[0];
        if (name === 'apply') {
          const from = args[0] % (text.length + 1);
          const to = Math.min(text.length, from + args[1]);
          step = ['apply', { from, to, insert: args[2] }];
          text = text.slice(0, from) + args[2] + text.slice(to);
        }
        for (const player of players) player.act(step);
      }
      await calm();
      if (lost.length)
        return { got: lost[0], wanted: 'no error that nobody can catch' };
      const [ours, theirs] = players.map(({ log }) =>
        log.map((line) => JSON.stringify(line))
      );
      for (let i = 0; i < Math.max(ours.length, theirs.length); i++)
        if (ours[i] !== theirs[i]) return { got: ours[i], wanted: theirs[i] };
      for (const { log } of players) log.length = 0;
    }
  } catch (error) {
    return { got: String(error), wanted: 'no error in a timer' };
  } finally {
    process.off('unhandledRejection', lose);
    clock.stop();
  }
}

/** Takes steps and checks away for as long as the versions still differ. */
async function shorten(versions, game) {
  for (const part of ['steps', 'checks'])
    for (let i = game[part].length - 1; i >= 0; i--) {
      const less = { ...game, [part]: game[part].toSpliced(i, 1) };
      if (await play(versions, less)) game = less;
    }
  return game;
}

/** Plays a random game, and gives the shortest one that still ends differently if there is a difference. */
export async function compareSlowChecks(versions, roll) {
  let game = makeGame(roll);
  if (!(await play(versions, game))) return;
  game = await shorten(versions, game);
  return { game, ...(await play(versions, game)) };
}
