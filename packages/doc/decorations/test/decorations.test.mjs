// Compares sets of decorations with those of prosemirror-view: on random documents, edits and searches.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { schema } from '../../test/original.mjs';
import { builds, runs } from '../../test/ours.mjs';
import {
  randomDocument,
  randomNodePosition,
  randomPosition,
  randomRange,
} from '../../test/random.mjs';
import { randomSelection, readSelection } from '../../test/selections.mjs';
import { ownEdit, randomEdit } from './edits.mjs';
import { original, randomLook } from './looks.mjs';
import { DecorationSet, selectedImages } from './original.mjs';

const root = fileURLToPath(new URL('../../../..', import.meta.url));
async function build(...flags) {
  const dir = mkdtempSync(join(tmpdir(), 'decorations-'));
  after(() => rmSync(dir, { recursive: true }));
  const args = [
    'build',
    'doc.decorations',
    '--emit',
    'js',
    ...flags,
    '-o',
    dir,
  ];
  await promisify(execFile)(join(root, 'tools/bloodjs/bloodjs'), args, {
    cwd: root,
  });
  return import(pathToFileURL(join(dir, 'doc/decorations.js')).href);
}
const [fast, checked] = await Promise.all([build('--fast'), build()]);
const isFast = (ours) => ours.doc === builds[0].doc;
const ownBuild = (ours) => (isFast(ours) ? fast : checked);

/** A document with decorations, for the original and for ours, which go through the same edits. */
class Marked {
  constructor(ours, c, doc) {
    Object.assign(this, { ours, c, deco: ownBuild(ours), p: ours.p });
    this.open(doc, ours.read(doc));
    this.set = DecorationSet.empty;
    this.own = this.deco.DecorationSet_new(this.p, this.ownDoc, []);
  }
  open(doc, ownDoc) {
    Object.assign(this, { doc, ownDoc });
  }
  pos(units) {
    return this.ours.pos(this.ownDoc, units);
  }
  /** Random decorations, as the original has them and as ours are. */
  random() {
    const { c, doc } = this;
    const marks = [];
    const own = [];
    const add = (look, from, to) => {
      const number = c.below(4);
      marks.push(original(look, from, to, number));
      own.push({ from: this.pos(from), to: this.pos(to), look, number });
    };
    for (let i = c.below(c.pick([2, 6, 12, 40])); i > 0; i--) {
      const at = randomPosition(c, doc);
      if (c.is(0.15)) add('Caret', at, at);
      else if (c.is(0.2)) {
        const pos = randomNodePosition(c, doc);
        if (c.is(0.85))
          add('SelectedImage', pos, pos + doc.nodeAt(pos).nodeSize);
        else add('SelectedImage', ...randomRange(c, doc));
      } else {
        // Most of them are short, like words.
        const most = Math.min(doc.content.size, at + c.pick([4, 12, 1000]));
        add(randomLook(c), at, randomPosition(c, doc, at, most));
      }
    }
    return [marks, own];
  }
  create() {
    const [marks, own] = this.random();
    this.set = DecorationSet.create(this.doc, marks);
    this.own = this.deco.DecorationSet_new(this.p, this.ownDoc, own);
  }
  /** Makes a random edit. Gives whether it changed something. */
  edit() {
    const tr = randomEdit(this.c, this.doc);
    if (!tr.steps.length) return false;
    const { doc, mapping } = ownEdit(this.ours, tr);
    const [gone, ownGone] = [[], []];
    const [before, kept] = [this.own, JSON.stringify(this.own)];
    this.open(tr.doc, doc);
    this.set = this.set.map(tr.mapping, tr.doc, {
      onRemove: (spec) => gone.push(spec.number),
    });
    this.own = this.deco.DecorationSet_mapTelling(
      this.own,
      this.p,
      doc,
      mapping,
      (number) => ownGone.push(number)
    );
    this.same(ownGone.sort(), gone.sort(), 'what is gone');
    if (isFast(this.ours)) assert.equal(JSON.stringify(before), kept);
    return true;
  }
  same(own, expected, what) {
    assert.deepEqual(own, expected, `${what} of ${JSON.stringify(this.doc)}`);
  }
  /** Ours as the original has them. `start` is where the positions count from in the document. */
  written(marks, start = 0) {
    const ownStart = this.pos(start);
    const units = (pos) => this.ours.units(this.ownDoc, ownStart + pos) - start;
    return marks.map(({ from, to, look, number }) => ({
      from: units(from),
      to: units(to),
      look,
      number,
    }));
  }
  sameMarks(own, expected, what, start) {
    const shown = expected.map(({ from, to, spec }) => ({
      from,
      to,
      look: spec.look,
      number: spec.number,
    }));
    this.same(this.written(own, start), shown, what);
  }
  compare() {
    const { c, deco, doc, set, own } = this;
    this.sameMarks(deco.DecorationSet_all(own), set.find(), 'all');
    for (let i = 0; i < 4; i++) {
      const [from, to] = c.is(0.3)
        ? Array(2).fill(randomPosition(c, doc))
        : randomRange(c, doc);
      const found = deco.DecorationSet_find(own, this.pos(from), this.pos(to));
      this.sameMarks(found, set.find(from, to), `what is at ${from}-${to}`);
    }
    const number = c.below(4);
    const wanted = set.find(
      undefined,
      undefined,
      (spec) => spec.number === number
    );
    this.sameMarks(
      deco.DecorationSet_numbered(own, number),
      wanted,
      `number ${number}`
    );
  }
}

runs('new sets, and what is found in them', 1000, (ours, c) => {
  const m = new Marked(ours, c, randomDocument(c));
  m.create();
  m.compare();
});

runs('sets that follow edits', 500, (ours, c) => {
  const m = new Marked(ours, c, randomDocument(c));
  m.create();
  for (let i = 0; i < 6; i++) if (m.edit()) m.compare();
});

runs('images in what is selected', 2000, (ours, c) => {
  const doc = randomDocument(c);
  const node = ours.read(doc);
  const selection = randomSelection(c, doc);
  const deco = ownBuild(ours);
  const set = deco.selectedImages(
    ours.p,
    node,
    readSelection(ours, node, selection)
  );
  assert.deepEqual(
    deco
      .DecorationSet_all(set)
      .map(({ from, to, look }) => [
        ours.units(node, from),
        ours.units(node, to),
        look,
      ]),
    selectedImages({ doc, selection })
      .find()
      .map(({ from, to }) => [from, to, 'SelectedImage']),
    `${JSON.stringify(selection)} in ${JSON.stringify(doc)}`
  );
});

/** Some changes leave children with nothing inside, which says nothing. */
function pruned(set) {
  const children = [];
  for (let i = 0; i < set.children.length; i += 3) {
    const inside = pruned(set.children[i + 2]);
    if (inside !== DecorationSet.empty)
      children.push(set.children[i], set.children[i + 1], inside);
  }
  return set.local.length || children.length
    ? new DecorationSet(set.local, children)
    : DecorationSet.empty;
}
function ownPruned(set) {
  const out = { local: set.local, starts: [], ends: [], inside: [] };
  set.inside.map(ownPruned).forEach((inside, i) => {
    if (!inside.local.length && !inside.starts.length) return;
    out.starts.push(set.starts[i]);
    out.ends.push(set.ends[i]);
    out.inside.push(inside);
  });
  return out;
}
/**
 * Whether the sets inside another one are still those of its children. Both lose track of a block that several steps
 * move somewhere else, until a later edit finds it again. What is added then goes to other places.
 */
function isSound({ children }, node) {
  for (let i = 0; i < children.length; i += 3) {
    const { node: child, offset } =
      children[i] < node.content.size ? node.childAfter(children[i]) : {};
    if (!child || offset !== children[i] || (i && offset <= children[i - 3]))
      return false;
    if (!isSound(children[i + 2], child)) return false;
  }
  return true;
}

runs('adding, removing and comparing', 700, (ours, c) => {
  const m = new Marked(ours, c, randomDocument(c));
  const { deco, p } = m;
  m.create();
  for (let i = 0; i < 5; i++) {
    if (c.is(0.3)) m.edit();
    if (!isSound(m.set, m.doc)) return;
    const [all, allOwn] = m.random();
    // The original also notes where it has left something out, and that changes what it does in later edits.
    const hasPlace = all.map(
      (mark) => DecorationSet.create(m.doc, [mark]).find().length > 0
    );
    const [marks, own] = [all, allOwn].map((list) =>
      list.filter((_, k) => hasPlace[k])
    );
    // In JavaScript a set that is changed stays as it was, since a view still has it. Natively it is used up.
    const [before, ownBefore] = [
      m.set,
      isFast(ours) ? m.own : structuredClone(m.own),
    ];
    if (c.is(0.4)) {
      m.set = m.set.add(m.doc, marks);
      m.own = deco.DecorationSet_add(m.own, p, m.ownDoc, own);
    } else {
      // Some that are in the set, and some that aren't.
      const found = m.set.find(
        undefined,
        undefined,
        (spec) => spec.number === 1
      );
      const ownFound = deco.DecorationSet_numbered(m.own, 1);
      m.set = m.set.remove([...marks, ...found]);
      m.own = deco.DecorationSet_remove(m.own, [...own, ...ownFound]);
    }
    m.compare();
    const again = DecorationSet.create(m.doc, m.set.find());
    const ownAgain = deco.DecorationSet_new(
      p,
      m.ownDoc,
      deco.DecorationSet_all(m.own)
    );
    const same = (a, b) => deco.isSame([ownPruned(a)], [ownPruned(b)]);
    m.same(
      same(ownBefore, m.own),
      pruned(before).eq(pruned(m.set)),
      'whether something changed'
    );
    m.same(
      same(ownAgain, m.own),
      again.eq(pruned(m.set)),
      'whether a new set is the same'
    );
  }
});

// The original only gives its class for several sets where a decoration is around a child that has another one.
const { constructor: Group } = (() => {
  const doc = schema.node('doc', null, [
    schema.node('paragraph', null, [schema.text('one')]),
  ]);
  return DecorationSet.create(doc, [
    original('Incoming', 0, 5, 0),
    original('Incoming', 1, 2, 0),
  ]).forChild(0, doc.firstChild);
})();

/** Compares what a view draws on a node and on everything inside it. */
function compareNode(all, source, own, node, ownNode, start) {
  const [m] = all;
  const { deco, p } = m;
  const marks = deco.decorationsOf(own, p, ownNode);
  m.sameMarks(
    marks,
    source.locals(node),
    `what is on ${node.type.name} at ${start}`,
    start
  );
  const children = m.ours.doc.Pool_nodes(
    p,
    m.ours.doc.Pool_content(p, ownNode)
  );
  node.forEach((child, offset, i) => {
    const ownOffset = m.pos(start + offset) - m.pos(start);
    const inside = deco.insideChild(own, p, children[i], ownOffset);
    compareNode(
      all,
      source.forChild(offset, child),
      inside,
      child,
      children[i],
      start + offset + 1
    );
  });
}
runs('what a view draws from several sets', 700, (ours, c) => {
  const doc = randomDocument(c);
  const all = Array.from(
    { length: 1 + c.below(3) },
    () => new Marked(ours, c, doc)
  );
  for (const m of all) m.create();
  const [{ ownDoc }] = all;
  compareNode(
    all,
    Group.from(all.map((m) => m.set)),
    all.map((m) => m.own),
    doc,
    ownDoc,
    0
  );
});

runs('how far two versions are the same', 700, (ours, c) => {
  const m = new Marked(ours, c, randomDocument(c));
  const { deco, p } = m;
  const another = () =>
    c.is(0.2) ? [deco.DecorationSet_new(p, m.ownDoc, m.random()[1])] : [];
  m.create();
  // Natively a set that is moved along is used up.
  const old = [structuredClone(m.own), ...another()];
  const oldSize = m.pos(m.doc.content.size);
  if (c.is(0.8)) m.edit();
  const now = [m.own, ...another()];
  const size = m.pos(m.doc.content.size);
  const [start, end] = [
    deco.sameStart(old, now),
    deco.sameEnd(old, oldSize, now, size),
  ];
  const children = ours.doc.Pool_nodes(p, ours.doc.Pool_content(p, m.ownDoc));
  let offset = 0;
  for (const child of children) {
    const after = offset + Number(ours.doc.Pool_size(p, child));
    const inside = deco.insideChild(now, p, child, offset);
    if (after <= start)
      m.same(
        deco.insideChild(old, p, child, offset),
        inside,
        `what is before ${start}`
      );
    const before = offset - size + oldSize;
    if (size - offset <= end && before >= 0)
      m.same(
        deco.insideChild(old, p, child, before),
        inside,
        `what is in the last ${end}`
      );
    offset = after;
  }
});
