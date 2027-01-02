// What the original keeps in Chrome, which is what an Electron app is made of, and how our app takes it over.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { build } from '../../../../tools/bloodjs/kept.mjs';
import { CHROME, playwright } from '../../../../tools/bloodjs/test/chrome.mts';
import { site, visit } from '../../test/chrome.mjs';
import { workspace } from '../../test/program.mjs';
import {
  chance,
  draft,
  edited,
  line,
  pick,
  random,
  seed,
  some,
} from '../../test/random.mjs';

const dir = workspace(
  'pub fn none() {}\n',
  ['library.native', 'library.native.electron', 'library', 'host', 'json'],
  `
@derive(json.Json)
struct Taken { documents: Vec<json.Value> = [], versions: Vec<Vec<json.Value>> = [], settings: Vec<str> = [], rules: str = "", problem: str = "" }

fn take(app: library.native.electron.App, folder: str, names: Vec<str>) -> Taken needs { std.sys.Fs, std.sys.Clock } {
    let t = Taken {}
    provide { host.Settings.Brief, host.Files.Brief } {
        library.native.take_settings(app)
        library.native.take_rules(app)
        for name in names { t.settings.push(host.Settings.get(name) ?? "-") }
        t.rules = std.text.from_utf8_lossy((host.Files.read(library.native.RULES) ?? .None) ?? [])
    }
    provide { library.native.Folder(folder, .Some(app.clone())) } {
        try { read_all(mut t)? } catch { why => t.problem = if why is .Refused { detail } { detail.clone() } else { "$why" } }
    }
    t
}
fn read_all(mut t: Taken) needs { library.Store } fails { library.NotKept } {
    for e in library.Store.list()? {
        if library.Store.read(e.document.id)? is .Some(d) { t.documents.push(library.Document.to_json(d)) }
        t.versions.push([library.Document.to_json(d) for d in library.Store.versions(e.document.id)?])
    }
}

/// The files of an app, in a folder with this path.
struct Files { paths: Vec<str> = [], bytes: Vec<Vec<u8>> = [] }
fn Files.read(mut f: Files, real: str, path: str) needs { std.sys.Fs } fails { std.sys.IoError } {
    for entry in std.sys.Fs.list(real)? {
        let (from, to) = ("$real/\${entry.name}", "$path/\${entry.name}")
        if std.sys.Fs.stat(from)?.kind is .Dir { f.read(from, to)?; continue }
        f.paths.push(to)
        f.bytes.push(std.sys.Fs.read(from)?)
    }
}
/// Writes the files, with a mistake in one of them if \`seed\` isn't 0. Gives its name.
fn Files.write(f: Files, seed: u64) -> str needs { std.sys.Fs } fails { std.sys.IoError } {
    let n = seed
    let (at, what, place, byte) = (draw(mut n) % f.paths.len(), draw(mut n) % 4, draw(mut n), draw(mut n) % 255 + 1)
    for i in 0..f.paths.len() {
        let data = f.bytes[i].clone()
        if n > 0 && i == at && !data.is_empty() {
            let from = place % data.len()
            match what {
                0 | 1 => data[from] ^= byte.to_u8()
                2 => data.truncate(from)
                _ => for j in from..std.num.min(from + 4096, data.len()) { data[j] = 0 }
            }
        }
        std.sys.Fs.write(f.paths[i], data)?
    }
    "\${["byte", "byte", "end", "hole"][what]} in \${f.paths[at]}"
}
fn draw(mut n: u64) -> u64 {
    if n == 0 { return 0 }
    n = n * 48271 % 2147483647
    n
}
fn make_folders(path: str) needs { std.sys.Fs } fails { std.sys.IoError } {
    if path.is_empty() || std.sys.Fs.exists(path)? { return }
    make_folders(std.path.parent(path) ?? "")?
    std.sys.Fs.create_dir(path)?
}
@derive(json.Json)
struct Round { mistake: str, problem: str, missing: u64 = 0, others: Vec<json.Value> = [] }
/// Takes everything over again and again, each time with another mistake in the files, and says what isn't as without one.
fn damage(files: Files, page: str, seed: u64, rounds: u64) -> Vec<Round> needs { std.sys.Fs, std.sys.Clock } fails { std.sys.IoError } {
    for path in files.paths { make_folders(std.path.parent(path) ?? "")? }
    let app = library.native.electron.App { folder: "/app", page: page.clone() }
    let _ = files.write(0)?
    let right = [json.encode(d) for d in take(app, "/right", []).documents]
    let out: Vec<Round> = []
    for i in 0..rounds {
        let mistake = files.write(seed * 1000 + i + 1)?
        let now = take(app, "/round$i", [])
        let others: Vec<json.Value> = []
        for d in now.documents { if !right.contains(json.encode(d)) { others.push(d.clone()) } }
        let missing = if right.len() > now.documents.len() { right.len() - now.documents.len() } else { 0 }
        out.push(Round { mistake, problem: now.problem.clone(), missing, others })
    }
    out
}

pub fn main() fails { std.sys.IoError } {
    provide { std.sys.Host } {
        let args = std.os.args()
        let app = library.native.electron.App { folder: args[1].clone(), page: args[2].clone() }
        if args[0] == "take" {
            let names = json.try_decode<Vec<str>>(args[4]) ?? []
            std.sys.Stdio.write_out("\${json.encode(take(app, args[3], names))}\\n")?
            return
        }
        let files = Files {}
        files.read("\${args[1]}/IndexedDB", "/app/IndexedDB")?
        let rounds = provide { std.sys.MemFs } { damage(files, args[2], args[3].parse_u64() ?? 1, args[4].parse_u64() ?? 1)? }
        std.sys.Stdio.write_out("\${json.encode(rounds)}\\n")?
    }
}
`
);
build('blood', ['build', 'native.main', '-o', 'program'], { cwd: dir });
const run = (...args) =>
  JSON.parse(
    execFileSync(join(dir, 'program'), args.map(String), {
      encoding: 'utf8',
      maxBuffer: 1 << 30,
    })
  );

const address = await site(
  `export { localDocuments as store } from './library/storage.ts';
   export { readDocument } from './library/documents.ts';
   export { loadRules, writeRule } from './remix/rules.ts';`
);
/** Chrome with a folder of its own, which an app would have as `folder`. */
async function person(profile = mkdtempSync(join(dir, 'profile-'))) {
  const context = await playwright.chromium.launchPersistentContext(profile, {
    executablePath: CHROME,
  });
  after(() => context.close());
  const page = await visit(context, address);
  return {
    page,
    close: () => context.close(),
    folder: join(profile, 'Default'),
  };
}
const files = (folder, kind) =>
  readdirSync(join(folder, 'IndexedDB'), { recursive: true }).filter((name) =>
    String(name).includes(kind)
  );
/** What our app has after it took over that folder. */
const taken = (folder, names = []) => {
  const documents = mkdtempSync(join(dir, 'documents-'));
  const found = run('take', folder, address, documents, JSON.stringify(names));
  return { ...found, folder: documents };
};

/** All that the original shows, and what it keeps, as JSON. */
const seen = (page) =>
  page.evaluate(async () => {
    const { store, loadRules } = window.original;
    const documents = await store.list();
    const versions = [];
    for (const { id } of documents) versions.push(await store.history(id));
    const open = indexedDB.open('gt.page');
    await new Promise((done) => (open.onsuccess = done));
    const all = open.result.transaction('documents').objectStore('documents');
    const request = all.getAll();
    await new Promise((done) => (request.onsuccess = done));
    open.result.close();
    return {
      documents,
      versions,
      raw: request.result.map((doc) => [doc.id, JSON.stringify(doc)]),
      rules: await loadRules(),
    };
  });
/** JavaScript can keep half a character, which no text in UTF-8 has. */
const whole = (value) =>
  JSON.parse(
    JSON.stringify(value).replace(
      /\\\\|\\ud[89ab]..\\ud[c-f]..|\\ud[89a-f]../g,
      (text) => (text.length === 6 ? '\ufffd' : text)
    )
  );

let moment = 1_700_000_000_000;
/** A document that no other one is as old as. */
const fresh = (more) => ({ ...draft(), updatedAt: (moment += 1000), ...more });
const letters = (count, from, size) =>
  some(count, count, () => String.fromCharCode(from + random(size))).join('');
const large = (text) =>
  fresh({
    title: '',
    content: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
    },
  });

/** What someone does with documents, step by step. */
function work(count) {
  const docs = [];
  return some(count, count, () => {
    const doc = docs.length && chance(0.7) ? pick(docs) : undefined;
    if (doc && chance(0.1)) {
      docs.splice(docs.indexOf(doc), 1);
      return { name: 'remove', id: doc.id };
    }
    const next = doc
      ? { ...edited(doc), updatedAt: (moment += 1000) }
      : fresh();
    docs[doc ? docs.indexOf(doc) : docs.length] = next;
    return { name: pick(['save', 'save', 'checkpoint']), doc: next };
  });
}
/** Takes these steps in the original. */
const take = (page, steps) =>
  page.evaluate(async (steps) => {
    const { store, readDocument } = window.original;
    for (const { name, id, doc } of steps) {
      if (name === 'remove') await store.remove(id, 'confirmed');
      else await store.save(readDocument(doc));
      if (name === 'checkpoint') await store.checkpoint(readDocument(doc));
    }
  }, steps);

const settings = {
  theme: 'dark',
  'document-order': JSON.stringify(['é', '👋']),
  'document-folders': JSON.stringify(some(3, 9, () => line())),
  large: `“${'x'.repeat(9000)}”`,
};
const rules = some(5, 9, (_, i) => ({
  id: `${'rule-'.repeat(1 + random(4))}${i}`,
  name: `Rule ${i}`,
  description: `Snow ${line(3)}`,
  color: '#aabbcc',
  source: `export default () => ${JSON.stringify(line())};`,
}));

/** Values that no document of GT Page has so far, but that a browser can keep. */
function addOddOnes() {
  const shared = { list: [1, 'é'], text: '👋' };
  const holes = [1, , 3];
  holes.length = 6;
  const sparse = [];
  sparse[3000] = 'far';
  const odd = {
    ...{ none: undefined, no: null, yes: true, 7: 1, '-1': 2, é: 3, '': 4 },
    numbers: [
      NaN,
      Infinity,
      -0,
      1e-7,
      2 ** 53,
      -5,
      0.1,
      2 ** 32 - 1,
      -(2 ** 31),
    ],
    texts: [
      '',
      '\ud83d',
      '\ud83d👋',
      'ÿ',
      '\u0100',
      '\0\b\f\n\u2028"\\',
      shared,
    ],
    ...{ shared, again: shared, holes, sparse, nested: [[[{}]], [], {}] },
  };
  const open = indexedDB.open('gt.page');
  return new Promise((done) => {
    open.onsuccess = () => {
      const tx = open.result.transaction('documents', 'readwrite');
      const documents = tx.objectStore('documents');
      documents.getAll().onsuccess = ({ target }) => {
        for (const doc of target.result.slice(0, 5))
          documents.put({ later: odd, ...doc, odd });
      };
      tx.oncomplete = () => done(open.result.close());
    };
  });
}

test('documents, versions, rules and settings come over as they were', async () => {
  const one = await person();
  await take(one.page, work(120));
  await take(one.page, [
    { name: 'checkpoint', doc: large(letters(40_000, 0x4e00, 20_000)) },
    { name: 'checkpoint', doc: large('Snow and ice. '.repeat(20_000)) },
    { name: 'save', doc: large(letters(150_000, 35, 90) + 'x'.repeat(1e5)) },
  ]);
  await one.page.evaluate(addOddOnes);
  await one.page.evaluate(
    async ({ settings, rules }) => {
      for (const [name, text] of Object.entries(settings))
        localStorage.setItem(`gt-page-${name}`, text);
      // An editor that somebody changed for themselves. There are none any more.
      localStorage.setItem('gt-page-build', '{"id":"one"}');
      for (const rule of rules) await window.original.writeRule(null, rule);
    },
    { settings, rules }
  );
  await one.close();

  // The next time, there is enough to do for the browser to put its log into tables.
  const two = await person(join(one.folder, '..'));
  const long = large('');
  for (let i = 0; i < 9; i++)
    await take(
      two.page,
      some(12, 12, () => ({
        name: 'save',
        doc: { ...long, title: letters(60_000, 35, 90) },
      }))
    );
  await take(two.page, work(40));
  const theirs = await seen(two.page);
  await two.close();
  assert.ok(files(two.folder, '.ldb').length, 'there are tables');
  assert.ok(files(two.folder, '.blob/').length, 'there are large values');

  const ours = taken(two.folder, [...Object.keys(settings), 'build']);
  const where = `seed ${seed}`;
  assert.equal(ours.problem, '', where);
  // The library passes over what it doesn't know, and the original doesn't.
  const known = theirs.documents.map(({ later, odd, ...doc }) => doc);
  assert.deepEqual(ours.documents, whole(known), where);
  assert.deepEqual(ours.versions, whole(theirs.versions), where);
  assert.deepEqual(ours.settings, [...Object.values(settings), '-'], where);
  assert.deepEqual(JSON.parse(ours.rules), theirs.rules, where);
  // Each file has all that was saved.
  for (const [id, text] of theirs.raw)
    assert.equal(
      JSON.stringify(
        JSON.parse(readFileSync(join(ours.folder, `${id}.json`), 'utf8'))
      ),
      JSON.stringify(whole(JSON.parse(text))),
      `${where}, ${id}`
    );
  assert.equal(readFileSync(join(ours.folder, 'taken'), 'utf8'), '');
});

/** Changes a lot in one transaction that doesn't end, until some of it is on the disk. */
function changeForever() {
  const open = indexedDB.open('gt.page');
  open.onsuccess = () => {
    const stores = ['documents', 'versions'];
    const tx = open.result.transaction(stores, 'readwrite');
    const [documents, versions] = stores.map((name) => tx.objectStore(name));
    const content = { type: 'doc', content: [{ type: 'paragraph' }] };
    const change = (id) => ({ id, title: 'Never', content, updatedAt: 9e15 });
    versions.clear();
    documents.getAllKeys().onsuccess = ({ target }) => {
      for (const [i, id] of target.result.entries())
        if (i % 2) documents.delete(id);
        else documents.put(change(id));
      for (let i = 0; i < 2000; i++)
        documents.put({ ...change(`never-${i}`), title: 'x'.repeat(2000) });
      const wait = () => (documents.get('never-0').onsuccess = wait);
      wait();
    };
  };
}

test('a transaction that the app never finished changes nothing', async () => {
  const { page, folder, close } = await person();
  await take(page, work(40));
  const { documents, versions } = await seen(page);
  await page.evaluate(changeForever);
  const first = Buffer.from('never-0', 'utf16le').swap16();
  const logs = () =>
    files(folder, '.log').map((name) =>
      readFileSync(join(folder, 'IndexedDB', String(name)))
    );
  while (!logs().some((log) => log.includes(first)))
    await new Promise((done) => setTimeout(done, 20));
  // What is there if the computer stops now.
  const copy = mkdtempSync(join(dir, 'copy-'));
  cpSync(join(folder, 'IndexedDB'), join(copy, 'IndexedDB'), {
    recursive: true,
  });
  const ours = taken(copy);
  assert.equal(ours.problem, '', `seed ${seed}`);
  assert.deepEqual(ours.documents, whole(documents), `seed ${seed}`);
  assert.deepEqual(ours.versions, whole(versions), `seed ${seed}`);

  // While it is open, nobody else can know what is true. Only a Mac says that it is.
  if (process.platform === 'darwin')
    assert.match(taken(folder).problem, /is still open/);
  await close();
  assert.deepEqual(taken(folder).documents, whole(documents), `seed ${seed}`);
});

/** The same text for the same document, whatever comes first in it. */
const plain = (value) =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort())
      : v
  );

test('a mistake in a file costs what it hits and nothing else', async () => {
  const { page, folder, close } = await person();
  const steps = work(60);
  await take(page, steps);
  const saved = await page.evaluate(
    (docs) => docs.map((doc) => window.original.readDocument(doc)),
    steps.filter(({ doc }) => doc).map(({ doc }) => doc)
  );
  await close();
  const known = new Set(whole(saved).map(plain));
  const rounds = run('damage', folder, address, seed, 250);
  for (const { mistake, problem, others } of rounds) {
    assert.equal(problem, '', `seed ${seed}: ${mistake}`);
    for (const doc of others)
      assert.ok(known.has(plain(doc)), `seed ${seed}: ${mistake}`);
  }
  const isHit = (round) => round.missing || round.others.length;
  const count = rounds.filter(isHit).length;
  assert.ok(count > 9 && count < rounds.length, `${count} of them did`);
});
