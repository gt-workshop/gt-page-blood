// Compares what may be in a node with prosemirror-model: every type in every state, and random nodes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { model, schema } from './original.mjs';
import { builds, outcome, runs } from './ours.mjs';
import { randomDocument, randomFragment } from './random.mjs';

const text = (value) => JSON.stringify(value);
const types = Object.keys(schema.nodes);

test('every type in every state', () => {
  const states = new Map();
  for (const build of builds) {
    const { doc } = build;
    const visit = (original, own) => {
      if (states.get(original) === own) return;
      states.set(original, own);
      assert.equal(doc.ContentMatch_validEnd(own), original.validEnd);
      assert.equal(
        doc.ContentMatch_defaultType(own),
        original.defaultType?.name
      );
      const textblock = original.next.find(
        ({ type }) => type.isTextblock && !type.hasRequiredAttrs()
      );
      assert.equal(
        doc.ContentMatch_defaultTextblock(own),
        textblock?.type.name
      );
      for (const name of types) {
        const type = schema.nodes[name];
        assert.deepEqual(
          doc.ContentMatch_findWrapping(own, name),
          original.findWrapping(type)?.map((t) => t.name),
          `${own} ${name}`
        );
        const [next, ownNext] = [
          original.matchType(type),
          doc.ContentMatch_matchType(own, name),
        ];
        assert.equal(ownNext !== undefined, next !== null, `${name} in ${own}`);
        if (next) visit(next, ownNext);
      }
      for (const [other, ownOther] of states)
        assert.equal(
          doc.ContentMatch_isCompatible(own, ownOther),
          original.compatible(other),
          `${own} ${ownOther}`
        );
    };
    for (const name of types) {
      visit(schema.nodes[name].contentMatch, doc.Type_contentMatch(name));
      for (const other of types)
        assert.equal(
          doc.Type_compatibleContent(name, other),
          schema.nodes[name].compatibleContent(schema.nodes[other])
        );
    }
  }
  // The original has some of them twice.
  assert.equal(new Set(states.values()).size, 11);
});

runs('what fits into random nodes', 1500, (ours, c) => {
  const { doc, p } = ours;
  const original = randomDocument(c);
  const node = ours.read(original);
  const [more, own] = ours.both(randomFragment(c, original));
  const nodes = [];
  original.descendants(
    (n, pos) =>
      void nodes.push([n, doc.Pool_nodeAt(p, node, ours.pos(node, pos))])
  );
  for (let i = 0; i < 10; i++) {
    const [n, ownNode] = c.pick(nodes);
    const from = c.below(n.childCount + 1);
    const to = from + c.below(n.childCount - from + 1);
    const type = c.pick(types);
    assert.equal(
      doc.Pool_canReplace(p, ownNode, from, to, own),
      n.canReplace(from, to, more)
    );
    assert.equal(
      doc.Pool_canReplaceWith(p, ownNode, from, to, type),
      n.canReplaceWith(from, to, schema.nodes[type])
    );
    assert.equal(
      doc.Pool_validContent(p, type, own),
      schema.nodes[type].validContent(more)
    );
    const [other, ownOther] = c.pick(nodes);
    assert.equal(doc.Pool_canAppend(p, ownNode, ownOther), n.canAppend(other));
    const toEnd = c.is(0.5);
    const start = c.below(more.childCount + 1);
    const filled = doc.Pool_fillBefore(
      p,
      doc.Pool_matchAt(p, ownNode, from),
      own,
      toEnd,
      start
    );
    assert.equal(
      filled && ours.text(doc.Pool_fragmentToJson(p, filled)),
      text(n.contentMatchAt(from).fillBefore(more, toEnd, start)?.content)
    );
    const fills = !schema.nodes[type].hasRequiredAttrs() && type !== 'text';
    const made = fills ? schema.nodes[type].createAndFill(null, more) : null;
    if (type === 'text') continue;
    const kind = doc.Type_defaultKind(type);
    const ownMade = kind && doc.Pool_createAround(p, kind, own);
    assert.equal(ownMade && ours.write(ownMade), text(made ?? undefined));
  }
});

runs('nodes that break the rules', 3000, (ours, c) => {
  const original = randomDocument(c);
  const value = JSON.parse(text(original));
  const nodes = [];
  const visit = (n) => {
    nodes.push(n);
    n.content?.forEach(visit);
  };
  visit(value);
  for (let i = 0; i <= c.below(2); i++) {
    const [n, other] = [c.pick(nodes), c.pick(nodes)];
    const content = n.content ?? [];
    if (c.is(0.4)) content.splice(c.below(content.length + 1), 1);
    else if (c.is(0.5) && !text(other).includes(text(n)))
      content.splice(c.below(content.length + 1), 0, other);
    else
      n.marks = [
        ...(n.marks ?? []),
        c.pick([
          { type: 'em' },
          { type: 'google_comment', attrs: { id: '1' } },
        ]),
      ];
  }
  const check = () => model.Node.fromJSON(schema, value).check();
  assert.equal(
    outcome(() => void ours.doc.Pool_check(ours.p, ours.read(value))),
    outcome(check),
    text(value)
  );
});
