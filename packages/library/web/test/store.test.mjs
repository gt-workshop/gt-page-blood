// The browser's store in Chrome, against the original's on the same documents, and each on what the other one saved.
import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { chance, draft, edited, pick, seed, some } from '../../test/random.mjs';
import { buildFast, workspace } from '../../test/program.mjs';
import { chrome } from '../../test/chrome.mjs';

const demo = workspace(
  `
/// One thing to do with the store.
pub struct Step { pub name: str, pub id: str, pub document: Option<json.Value>, pub is_confirmed: bool }
pub struct Answer { pub documents: Vec<json.Value> = [], pub said: str = "", pub problem: str = "" }

pub fn open() -> js.Fn<fn(Step) -> js.Promise<Answer>> needs { std.tasks.Tasks } { provide { js.Clock, js.Random } { answers() } }
fn answers() -> js.Fn<fn(Step) -> js.Promise<Answer>> needs { std.sys.Clock, std.sys.Random, std.tasks.Tasks } {
    provide { library.web.Indexed } { js.answer_later({ step => answer(step) }) }
}
fn answer(s: Step) -> Answer needs { library.Store } {
    match try perform(s) { .Ok(answer) => answer, .Err(why) => Answer { problem: why.problem().text() } }
}
fn perform(s: Step) -> Answer needs { library.Store } fails { library.NotKept } {
    match s.name {
        "list" => {
            let documents: Vec<json.Value> = []
            for e in library.Store.list()? { if e.whole() is .Some(d) { documents.push(library.Document.to_json(d)) } }
            Answer { documents }
        }
        "read" => Answer { documents: if library.Store.read(s.id)? is .Some(d) { [library.Document.to_json(d)] } else { [] } }
        "save" => { library.Store.save(document(s)?)?; Answer {} }
        "remove" => Answer { said: spelled(library.Store.remove(s.id, s.is_confirmed, if s.document is .Some(_) { .Some(document(s)?) } else { .None })?) }
        "versions" => Answer { documents: [library.Document.to_json(d) for d in library.Store.versions(s.id)?] }
        "snapshot" => Answer { said: if library.Store.snapshot(document(s)?)? { "kept" } else { "the same" } }
        "leave" => { library.web.leave(document(s)?); Answer {} }
        _ => Answer {}
    }
}
fn document(s: Step) -> library.Document fails { library.NotKept } {
    try { library.read_document(s.document ?? json.null())? } catch { library.Unreadable {} => fail .Unreadable }
}
fn spelled(answer: library.Removal) -> str { match answer { .Removed => "removed", .Changed => "changed", .Confirm => "confirm" } }

/// The first rule that the store breaks, or nothing.
pub fn rules() -> str needs { std.tasks.Tasks } { provide { js.Clock, js.Random } { broken() } }
fn broken() -> str needs { std.sys.Clock, std.sys.Random, std.tasks.Tasks } {
    provide { library.web.Indexed } { library.try_store() ?? "it can't keep documents" }
}
`,
  ['library.web']
);
const { open, tab, address } = await chrome(
  `export { localDocuments } from './library/storage.ts';
   export { readDocument } from './library/documents.ts';`,
  buildFast(demo)
);

/** Lets a page take steps with either store, at the moments they say, and look at what is saved. */
async function prepare(page) {
  await page.evaluate(() => {
    const ask = (window.ask = window.ours.open());
    const { localDocuments: store, readDocument } = window.original;
    const theirs = {
      list: async () => ({ documents: await store.list() }),
      read: async ({ id }) => ({
        documents: (await store.list()).filter((d) => d.id === id),
      }),
      save: async ({ document }) =>
        void (await store.save(readDocument(document))),
      remove: async ({ id, isConfirmed, document }) => ({
        said: await store.remove(
          id,
          isConfirmed ? 'confirmed' : 'blank',
          document && readDocument(document)
        ),
      }),
      versions: async ({ id }) => ({ documents: await store.history(id) }),
      snapshot: async ({ document }) => ({
        said: (await store.checkpoint(readDocument(document)))
          ? 'kept'
          : 'the same',
      }),
    };
    const none = { documents: [], said: '', problem: '' };
    globalThis.Temporal = undefined;
    window.take = async (steps) => {
      const answers = [];
      for (const { who, at, ...step } of steps) {
        if (at) Date.now = () => at;
        const answer =
          who === 'ours'
            ? await ask(step)
            : await theirs[step.name](step).catch((e) => ({
                problem: e.message,
              }));
        answers.push({ ...none, ...answer });
      }
      return answers;
    };
    const request = (r) =>
      new Promise((done, fail) => {
        r.onsuccess = () => done(r.result);
        r.onerror = () => fail(r.error);
      });
    /** Everything in the database, or puts that there. */
    window.raw = async (documents, versions) => {
      const db = await request(indexedDB.open('gt.page'));
      const stores = ['documents', 'versions'];
      const tx = db.transaction(stores, 'readwrite');
      for (const [i, list] of [documents, versions].entries())
        for (const value of list ?? []) tx.objectStore(stores[i]).put(value);
      const found = { version: db.version };
      for (const name of stores) {
        const store = tx.objectStore(name);
        found[name] = {
          keyPath: store.keyPath,
          keys: await request(store.getAllKeys()),
          values: await request(store.getAll()),
        };
      }
      db.close();
      return found;
    };
  });
  return {
    page,
    take: (steps) => page.evaluate((s) => window.take(s), steps),
    raw: (...all) => page.evaluate((a) => window.raw(...a), all),
  };
}
const prepared = async () => prepare(await open());

/** What a person could do, with documents from all versions of GT Page. */
function steps(count) {
  const ids = ['a', 'b', 'c', 'a1', 'é'];
  const drafts = new Map(ids.map((id) => [id, { ...draft(), id }]));
  const blank = (id) => ({
    ...{ formatVersion: 4, id, title: '', createdAt: 1, updatedAt: 2 },
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
  });
  let at = 1e12;
  return some(count, count, () => {
    const id = pick(ids);
    // A clock can stand still or go back.
    at += pick([0, 1, 1, 50, 50, -20]);
    if (chance(0.5)) drafts.set(id, edited(drafts.get(id)));
    const document = {
      ...(chance(0.2) ? blank(id) : drafts.get(id)),
      updatedAt: at,
    };
    const name = pick([
      ...['list', 'read', 'save', 'save', 'save', 'remove', 'versions'],
      ...['snapshot', 'snapshot', 'snapshot', 'snapshot'],
    ]);
    const other = name !== 'remove' || chance(0.3);
    return {
      ...{ name, id, at, isConfirmed: chance(0.3) },
      ...(other && {
        document: name === 'remove' ? blank(pick(ids)) : document,
      }),
    };
  });
}

const note = (id, text, more) => ({
  ...{ formatVersion: 4, id, title: id, createdAt: 1, updatedAt: 2 },
  content: {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  },
  ...more,
});
const save = (document) => ({ name: 'save', who: 'ours', document });
const leave = (document) => ({ name: 'leave', who: 'ours', document });
const list = { name: 'list', who: 'ours' };
const titles = ({ documents }) => documents.map(({ title }) => title);

/** What a document doesn't have can still be there without a value. */
const unset = Object.fromEntries(
  [
    ...['formatVersion', 'title', 'importFormat', 'markdownUrl', 'githubUrl'],
    ...['githubAccess', 'githubSource', 'githubTarget', 'githubDirty'],
  ].map((name) => [name, undefined])
);
const withoutUnset = (answers) => JSON.parse(JSON.stringify(answers));

// Made before the tests, which run side by side, so that a seed makes the same ones again.
const same = steps(400);
const mixed = steps(150).flatMap((step) => [
  { ...step, who: pick(['ours', 'theirs']) },
  ...['list', 'versions'].flatMap((name) => [
    { name, id: step.id, who: 'ours' },
    { name, id: step.id, who: 'theirs' },
  ]),
]);
const old = some(100, 100, (_, i) => {
  const document = { ...draft(), id: `id-${i}` };
  return i % 2 ? document : { ...unset, ...document };
});
// It has a title, because ours never deletes one that it can't read, even if it looks blank.
const newer = { ...draft(), id: 'new', title: 'New', formatVersion: 5 };

suite('documents in Chrome', { concurrency: true }, () => {
  test('the store follows the rules of every store', async () => {
    const page = await open();
    assert.equal(await page.evaluate(() => window.ours.rules()), '');
  });

  test('both do the same and keep the same', async () => {
    const [ours, theirs] = await Promise.all(
      ['ours', 'theirs'].map(async (who) => {
        const { take, raw } = await prepared();
        const answers = await take(same.map((step) => ({ ...step, who })));
        return { answers, raw: await raw() };
      })
    );
    for (const [i, step] of same.entries())
      assert.deepEqual(
        ours.answers[i],
        theirs.answers[i],
        `seed ${seed}, step ${i}: ${JSON.stringify(step)}`
      );
    assert.deepEqual(ours.raw, theirs.raw, `seed ${seed}`);
    // There was something to compare on the way, whatever is left.
    const most = (name) =>
      Math.max(
        ...same.map((step, i) =>
          step.name === name ? ours.answers[i].documents.length : 0
        )
      );
    assert.ok(most('list') > 1 && most('versions') > 1);
  });

  test('a large library comes as a whole and in the same order', async () => {
    const { take, raw } = await prepared();
    await take([list]);
    // Ours reads 500 at once.
    for (const count of [1000, 1201]) {
      const moments = (_, i) => ({ updatedAt: (i * 7919) % 400 });
      const more = Array.from({ length: count }, moments);
      await raw(more.map((own, i) => note(`id-${i}`, 'A', own)));
      const [ours, theirs] = await take([list, { ...list, who: 'theirs' }]);
      assert.equal(ours.documents.length, count);
      assert.deepEqual(titles(ours), titles(theirs));
    }
  });

  test('each one opens what the other one saved', async () => {
    const { take } = await prepared();
    const answers = await take(mixed);
    for (let i = 0; i < mixed.length; i += 5) {
      const where = `seed ${seed}, step ${i / 5}: ${JSON.stringify(mixed[i])}`;
      assert.deepEqual(answers[i + 1], answers[i + 2], `list, ${where}`);
      assert.deepEqual(answers[i + 3], answers[i + 4], `versions, ${where}`);
    }
  });

  test('drafts from before documents had a form open too', async () => {
    const { take, raw } = await prepared();
    await take([{ name: 'list', who: 'theirs' }]);
    await raw(old, old);
    const reads = ['ours', 'theirs'].flatMap((who) => [
      { name: 'list', who },
      ...old.map(({ id }) => ({ name: 'versions', id, who })),
    ]);
    const answers = withoutUnset(await take(reads));
    const half = reads.length / 2;
    assert.equal(answers[0].documents.length, old.length);
    assert.deepEqual(
      answers.slice(0, half),
      answers.slice(half),
      `seed ${seed}`
    );
  });

  test('people read the same when a newer GT Page saved a document', async () => {
    const { take, raw } = await prepared();
    const [ours] = await take([{ name: 'list', who: 'ours' }]);
    assert.equal(ours.problem, '');
    await raw([newer], [newer]);
    const answers = await take(
      ['ours', 'theirs'].flatMap((who) => [
        { name: 'list', who },
        { name: 'versions', id: 'new', who },
        { name: 'remove', id: 'new', isConfirmed: false, who },
      ])
    );
    assert.deepEqual(answers.slice(0, 3), answers.slice(3));
    assert.match(answers[0].problem, /couldn’t read this document/);
  });

  test('a full disk changes nothing and says so', async () => {
    const { page, take } = await prepared();
    const client = await page.context().newCDPSession(page);
    const origin = address.slice(0, -1);
    const quota = (size) =>
      client.send('Storage.overrideQuotaForOrigin', { origin, ...size });
    await quota({ quotaSize: 1_000_000 });
    const long = note('a', 'x'.repeat(5_000_000));
    const answers = await take([
      save(note('a', 'A')),
      save(long),
      { ...save(long), who: 'theirs' },
      { name: 'snapshot', who: 'ours', document: long },
      { name: 'versions', who: 'ours', id: 'a' },
      { name: 'read', who: 'ours', id: 'a' },
    ]);
    assert.equal(answers[0].problem, '');
    assert.match(answers[1].problem, /^Local storage is full\./);
    assert.equal(answers[2].problem, answers[1].problem);
    assert.equal(answers[3].problem, answers[1].problem);
    assert.deepEqual(answers[4].documents, []);
    assert.deepEqual(answers[5].documents, [note('a', 'A')]);
    await quota({});
    const [again, now] = await take([save(long), list]);
    assert.equal(again.problem, '');
    assert.deepEqual(now.documents, [long]);
  });

  test('a database that can’t be opened is tried again the next time', async () => {
    const { page, take } = await prepared();
    await page.evaluate(
      () =>
        new Promise((done) => {
          const open = indexedDB.open('gt.page', 2);
          open.onsuccess = () => done(open.result.close());
        })
    );
    const [ours, theirs] = await take([list, { ...list, who: 'theirs' }]);
    assert.match(
      ours.problem,
      /^GT Page couldn’t access your local documents\./
    );
    assert.equal(ours.problem, theirs.problem);
    await page.evaluate(
      () =>
        new Promise((done) => {
          indexedDB.deleteDatabase('gt.page').onsuccess = () => done();
        })
    );
    const answers = await take([save(note('a', 'A')), list]);
    assert.deepEqual(titles(answers[1]), ['a']);
  });

  test('tabs share the documents and don’t keep each other waiting', async () => {
    const one = await prepared();
    const two = await prepare(await tab(one.page.context()));
    await one.take([save(note('a', 'A')), save(note('b', 'B'))]);
    assert.deepEqual(titles((await two.take([list]))[0]), ['a', 'b']);
    // Someone clears the site's data, or a newer version changes the database.
    const isBlocked = await two.page.evaluate(
      () =>
        new Promise((done) => {
          const request = indexedDB.deleteDatabase('gt.page');
          request.onblocked = () => done(true);
          request.onsuccess = () => done(false);
        })
    );
    assert.equal(isBlocked, false);
    for (const { take } of [one, two]) {
      const answers = await take([save(note('c', 'C')), list]);
      assert.deepEqual(titles(answers[1]), ['c']);
    }
  });

  test('what a page has left is there again, unless something newer is', async () => {
    const { page, take } = await prepared();
    const left = () =>
      page.evaluate(() =>
        Object.keys(localStorage).filter((key) => key.startsWith('gt.page/'))
      );
    const at = (updatedAt, text, id = 'a') => note(id, text, { updatedAt });
    const documents = async (...steps) =>
      (await take([...steps, list])).at(-1).documents;

    const never = at(5, 'Nobody has saved this', 'b');
    assert.deepEqual(await documents(leave(never)), [never]);
    const more = at(7, 'A letter more');
    const both = [more, never];
    assert.deepEqual(await documents(save(at(6, 'A')), leave(more)), both);
    // Somebody can write twice in a moment.
    const same = at(7, 'Two letters more');
    assert.deepEqual(await documents(leave(same)), [same, never]);
    assert.deepEqual(await documents(leave(at(6, 'Older'))), [same, never]);
    assert.deepEqual(await left(), []);
    // The page has stayed, and what it has left is saved by now.
    await take([leave(at(8, 'B')), save(at(8, 'B'))]);
    assert.deepEqual(await left(), []);
    await take([leave(at(9, 'C')), save(at(8, 'B'))]);
    assert.deepEqual(await left(), ['gt.page/left/a']);
    const [read] = await take([{ name: 'read', who: 'ours', id: 'a' }]);
    assert.deepEqual(read.documents, [at(9, 'C')]);
  });

  test('a document is gone with what a page has left of it', async () => {
    const { take } = await prepared();
    const remove = { name: 'remove', who: 'ours', id: 'a' };
    const blank = note('a', '', { title: '', updatedAt: 1 });
    const [, , answer] = await take([
      save(blank),
      leave(note('a', 'Words')),
      { ...remove, isConfirmed: false },
    ]);
    assert.equal(answer.said, 'changed');
    const answers = await take([
      leave(note('a', 'More', { updatedAt: 3 })),
      { ...remove, isConfirmed: true },
      list,
    ]);
    assert.equal(answers[1].said, 'removed');
    assert.deepEqual(answers[2].documents, []);
  });

  test('what a page can’t leave or read does no harm', async () => {
    const { page, take } = await prepared();
    const own = note('a', 'A');
    await take([save(own), leave(note('b', 'x'.repeat(6_000_000)))]);
    const others = { 'gt.page/left/c': '{', 'gt.page/left/new': newer };
    await page.evaluate((all) => {
      for (const [key, value] of Object.entries(all))
        localStorage.setItem(
          key,
          typeof value === 'string' ? value : JSON.stringify(value)
        );
    }, others);
    const [answer] = await take([list]);
    assert.deepEqual(answer.documents, [own]);
    // A newer GT Page can still read its own.
    const stays = () => localStorage.getItem('gt.page/left/new') !== null;
    assert.ok(await page.evaluate(stays));
  });

  test('an edit is safe at once, even if a busy tab crashes right after it', async () => {
    const { page, take } = await prepared();
    await take([list]);
    for (let i = 1; i <= 3; i++) {
      const { page: one, take: takeThere } = await prepare(
        await tab(page.context())
      );
      await takeThere([list]);
      const client = await one.context().newCDPSession(one);
      const crashed = one.waitForEvent('crash');
      // Nobody waits until it is saved, and nobody could hear that it is.
      await one.evaluate(
        (step) => {
          void window.ask(step);
          setTimeout(() => {
            const end = performance.now() + 60;
            while (performance.now() < end);
          });
        },
        save(note('a', `${i}`))
      );
      void client.send('Page.crash').catch(() => {});
      await crashed;
      const [now] = await take([list]);
      assert.deepEqual(now.documents, [note('a', `${i}`)]);
    }
  });
});
