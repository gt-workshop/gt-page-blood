// Our session against the original's, in two made-up worlds that are the same: a person who types, saves, opens and closes,
// others who write in the same document, and a network that is slow and breaks. Both have to ask Google for the same things
// at the same times, and to show the same after everything that happens.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canEdit,
  GoogleSession,
} from '../../../apps/page/src/library/googleSession.ts';
import { watchGoogle } from '../../../apps/page/src/library/googlePoll.ts';
import { schema } from '../../doc/test/original.mjs';
import { Chance, seed } from '../../doc/test/random.mjs';
import { randomEdits, TYPING } from './edits.mjs';
import { checked, fast, sessionOf } from './session.mjs';
import { Google, Time } from './world.mjs';

/** Ends a life in which the original's merging cut a character in half, which our checked build can't hold. */
class Halved extends Error {}

/** A person with the editor, who uses one of the sessions. */
class Person {
  log = [];
  #page;
  #source;
  #updates = 0;
  constructor(Session, google) {
    this.google = google;
    this.session = new Session(google.client);
    this.session.subscribe(() => this.follow());
    const visibility = {
      hidden: false,
      addEventListener() {},
      removeEventListener() {},
    };
    this.ends = [watchGoogle(() => this.session.poll(), 350, visibility)];
    google.time.saveLast(this.session);
    this.autosave();
  }
  autosave() {
    this.stopSaving = this.session.autosave();
  }
  end() {
    for (const end of [...this.ends, this.stopSaving]) end();
  }
  /** What the editor does after each change of the session: it takes over what comes from outside. */
  follow() {
    const { file } = this.session.snapshot();
    const page = file && file.doc.id + ' ' + file.tab.id;
    const { updates } = this.session;
    const source = file?.merged ?? file?.tab.content;
    const isNew =
      updates === undefined
        ? source !== this.#source
        : updates !== this.#updates;
    if (page !== this.#page) this.shown = file?.draft ?? file?.tab.content;
    else if (file && isNew) this.shown = source;
    this.#page = page;
    this.#source = source;
    this.#updates = updates;
  }
  edit(content) {
    const { file } = this.session.snapshot();
    if (!file || !canEdit(file)) return;
    this.shown = content;
    this.session.edit(content);
  }
  /** Notes how something ends, and when. */
  note(name, promise) {
    promise.then(
      (result) => this.log.push([Date.now(), name, result]),
      (error) => this.log.push([Date.now(), name, error.code ?? error.name])
    );
  }
  /** Everything about it, with what happened `last`: the last few things, unless `all` has to be there. */
  state(all = false) {
    const { file, saving, error, offline } = this.session.snapshot();
    const last = (log) => (all ? log : [log.length, ...log.slice(-4)]);
    const state = {
      shown: this.shown,
      saving: !!saving,
      error,
      offline,
      log: last(this.log),
      asked: last(this.google.log),
    };
    if (!file) return JSON.stringify(state);
    const { doc, tab, metadata, draft, merged, conflict, pendingWrite } = file;
    const { version, canEdit, canCopy, canComment, canRename } = metadata;
    return JSON.stringify({
      ...state,
      doc: [
        doc.id,
        doc.title,
        doc.revisionId ?? '',
        doc.tabs.map((own) => own.id ?? own),
      ],
      tab: [
        tab.id,
        tab.content,
        tab.paragraphs.map(({ start, end }) => [start, end]),
      ],
      can: [canEdit, canCopy, canComment, !!canRename].map(Boolean),
      // After access was lost, nothing depends on the version any more.
      version: (canEdit || canCopy || canComment) && version,
      draft,
      merged,
      conflict: !!conflict,
      pending: pendingWrite && [!!pendingWrite.confirmed, pendingWrite.sent],
    });
  }
}

/** What is different between two states, with what was just asked. */
function differences(wanted, found) {
  const start = (value) => JSON.stringify(value)?.slice(0, 700);
  const lines = [];
  for (const key of new Set([...Object.keys(wanted), ...Object.keys(found)])) {
    const [one, other] = [wanted[key], found[key]];
    if (JSON.stringify(one) === JSON.stringify(other)) continue;
    if (key !== 'asked' && key !== 'log')
      lines.push(
        `${key}:`,
        `  original ${start(one)}`,
        `  ours     ${start(other)}`
      );
    else {
      const from = Math.max(
        0,
        one.findIndex(
          (line, i) => JSON.stringify(line) !== JSON.stringify(other[i])
        ) - 4
      );
      for (const [name, all] of [
        ['original', one],
        ['ours', other],
      ])
        lines.push(
          `${key} of ${name}:`,
          ...all
            .slice(from, from + 8)
            .map((line) => '  ' + start(line).slice(0, 260))
        );
    }
  }
  return lines;
}

/**
 * Whether the original would show the text from before its last save if somebody chose the tab once more. Its list of tabs has
 * that text until the document is read again, and throwing the edits away makes it forget that it still has to. Ours shows what
 * was saved.
 */
const isBehind = (session) => {
  const { file } = session.snapshot();
  const listed = file?.doc.tabs.find((tab) => tab.id === file.tab.id);
  return (
    !file?.pendingWrite &&
    JSON.stringify(listed?.content) !== JSON.stringify(file?.tab.content)
  );
};

/** What can happen, and how often. Each gets the chance of the run, and does the same for both people. */
const EVENTS = {
  type: [
    30,
    (c, both) => {
      const { shown } = both[0];
      if (!shown) return;
      const kinds = c.is(0.9) ? TYPING : undefined;
      const next = randomEdits(c, schema.nodeFromJSON(shown), {
        count: 1 + c.below(2),
        kinds,
        odd: 0.01,
      }).toJSON();
      for (const person of both) person.edit(next);
    },
  ],
  goBack: [
    3,
    (_c, both) =>
      both.forEach((person) =>
        person.edit(person.session.snapshot().file?.tab.content)
      ),
  ],
  othersWrite: [
    12,
    (c, both) => {
      const id = c.is(0.8) ? 'one' : 'two';
      for (const { google } of both) google.write(id);
    },
  ],
  access: [
    2,
    (c, both) => {
      const turned = [
        c.is(0.7) ? 'one' : 'two',
        c.pick([
          'canEdit',
          'canEdit',
          'canCopy',
          'canComment',
          'canRename',
          'hasRevision',
          'hasRevision',
          'tab',
        ]),
      ];
      for (const { google } of both) google.turn(...turned);
    },
  ],
  open: [
    3,
    (c, both) => {
      const asked = [
        c.pick(['one', 'two']),
        c.pick([undefined, undefined, 't.0', 't.1', 'gone']),
      ];
      const stops = c.is(0.2) ? c.below(300) : undefined;
      for (const person of both) {
        const controller = new AbortController();
        if (stops !== undefined) setTimeout(() => controller.abort(), stops);
        person.note('open', person.session.open(...asked, controller.signal));
      }
    },
  ],
  select: [
    3,
    (c, both) => {
      const tab = c.pick(['t.0', 't.1', 'gone']);
      if (isBehind(both[0].session)) return;
      for (const { log, session } of both)
        log.push(['select', session.select(tab)]);
    },
  ],
  rename: [
    1,
    (c, both) => {
      const [id, title] = [
        c.is(0.9) ? undefined : 'two',
        c.pick(['New', 'Newer']),
      ];
      for (const person of both)
        person.note(
          'rename',
          person.session.rename(
            id ?? person.session.snapshot().file?.doc.id ?? 'one',
            title
          )
        );
    },
  ],
  close: [
    1,
    (c, both) => {
      const discards = c.is(0.3);
      for (const { log, session } of both)
        log.push(['close', session.close(discards)]);
    },
  ],
  discard: [
    1,
    (_c, both) =>
      both.forEach(({ session }) => {
        session.discard();
        void session.refresh(true);
      }),
  ],
  refresh: [
    2,
    (_c, both) =>
      both.forEach((person) =>
        person.note(
          'refresh',
          person.session.refresh(true).then(() => 'done')
        )
      ),
  ],
  save: [2, (_c, both) => both.forEach(({ session }) => void session.save())],
  flush: [
    4,
    (_c, both) =>
      both.forEach((person) => person.note('flush', person.session.flush())),
  ],
  comments: [
    1,
    (_c, both) => both.forEach(({ session }) => session.invalidateAnchors()),
  ],
  autosave: [
    1,
    (_c, both) =>
      both.forEach((person) => {
        person.stopSaving();
        setTimeout(() => person.autosave(), 900);
      }),
  ],
};
const ALL = Object.entries(EVENTS).flatMap(([name, [often]]) =>
  Array(often).fill(name)
);
const counts = {};

async function live(ours, own, steps = 60) {
  const time = new Time();
  const c = new Chance(own);
  const options = {
    failures: c.pick([0, 0.03, 0.15]),
    slow: c.pick([0, 0.1, 0.4]),
    odd: c.pick([0, 0, 0.02]),
  };
  const people = [GoogleSession, sessionOf(ours)].map(
    (Session) => new Person(Session, new Google(own, time, options))
  );
  const happened = [];
  const states = () => people.map((person) => JSON.parse(person.state(true)));
  const check = () => {
    const [wanted, found] = people.map((person) => person.state());
    // JSON writes half a character as a number.
    if (ours === checked && /\\ud[89a-f]/.test(wanted)) throw new Halved();
    if (found !== wanted)
      throw new Error(
        [...happened.slice(-12), ...differences(...states())].join('\n')
      );
  };
  const act = async (name) => {
    happened.push(`${time.now - 1e9} ${name}`);
    EVENTS[name][1](c, people);
    await time.settle();
    check();
  };
  try {
    for (const person of people)
      person.note('open', person.session.open('one'));
    await time.pass(c.next() * 600, check);
    for (let i = 0; i < steps; i++) {
      await act(c.pick(ALL));
      await time.pass(c.next() * c.pick([20, 300, 300, 1500, 4000]), check);
    }
    // In the end both have saved the same.
    await time.pass(20000, check);
    assert.deepEqual(people[1].google.files, people[0].google.files);
    for (const line of people[0].google.log) {
      const kind = JSON.parse(line)[1];
      counts[kind] = (counts[kind] ?? 0) + 1;
    }
    for (const [name, one] of Object.entries(
      people[0].session.snapshot().file ?? {}
    ))
      if (one === true) counts[name] = (counts[name] ?? 0) + 1;
  } catch (error) {
    if (error instanceof Halved)
      return void (counts.halved = (counts.halved ?? 0) + 1);
    // What both ask next often says more.
    await time.pass(1000);
    throw new Error(
      [
        error.message,
        'A second later:',
        ...differences(...states()).filter(
          (line) => !/^ .*{/.test(line) || /\[/.test(line)
        ),
      ].join('\n'),
      { cause: error }
    );
  } finally {
    for (const person of people) person.end();
    time.end();
  }
}

const times = Number(process.env.RUNS ?? 1);
for (const [name, build, count] of [
  ['the fast build', fast, 60],
  ['the checked build', checked, 15],
]) {
  test(`${name} lives as the original`, { skip: !build }, async () => {
    for (let i = 0; i < count * times; i++) {
      const own = (seed + i * 7919) >>> 0;
      await live(build, own).catch((error) => {
        throw new Error(`Run it again with SEED=${own}\n${error.message}`, {
          cause: error,
        });
      });
    }
  });
}
// Looking for news and saving can be due at the same moment, in any order. SEED=489169104 came upon that by chance.
for (const order of [
  ['poll', 'save'],
  ['save', 'poll'],
]) {
  test(`both ${order.join(' and then ')} at the same moment`, async () => {
    const time = new Time();
    const calm = { failures: 0, slow: 0, odd: 0 };
    const people = [
      GoogleSession,
      ...[fast, checked].filter(Boolean).map(sessionOf),
    ].map((Session) => new Person(Session, new Google(1, time, calm)));
    const all = (act) => people.forEach((person) => void act(person));
    try {
      all(({ session }) => session.open('one'));
      await time.pass(1000);
      all((person) => person.end());
      const next = randomEdits(
        new Chance(3),
        schema.nodeFromJSON(people[0].shown),
        { count: 1, kinds: TYPING, odd: 0 }
      ).toJSON();
      all((person) => person.edit(next));
      const before = people[0].google.log.length;
      for (const kind of order) all(({ session }) => session[kind]());
      const asked = people[0].google.log
        .slice(before)
        .map((line) => JSON.parse(line)[1]);
      assert.deepEqual(
        asked,
        order[0] === 'save' ? ['save'] : ['revision', 'save']
      );
      await time.pass(1000);
      all(({ session }) => session.refresh(true));
      await time.pass(1000);
      const [wanted, ...found] = people.map((person) =>
        JSON.parse(person.state(true))
      );
      for (const own of found) assert.deepEqual(own, wanted);
      assert.equal(wanted.draft, undefined);
      for (const { google } of people)
        assert.deepEqual(google.files, people[0].google.files);
    } finally {
      time.end();
    }
  });
}
test('a lot has happened in them', () => {
  console.log(JSON.stringify(counts));
  for (const kind of ['metadata', 'revision', 'get', 'save', 'rename'])
    assert.ok(counts[kind] > 2, kind);
});
