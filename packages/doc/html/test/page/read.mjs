// Reading elements as documents, with random options, as ours and ProseMirror do it.
import { DOMParser } from 'prosemirror-model';
import { schema } from 'original/schema';
import { equal } from './equal.mjs';
import { nodesIn, randomElement, written } from './tree.mjs';

const parser = DOMParser.fromSchema(schema);
const jsx = { name: 'Note', open: '<Note>', close: '</Note>' };
const ATTRIBUTES = {
  mdx_component: jsx,
  mdx_span: jsx,
  heading: { level: 2 },
  image: { src: 'x' },
  link: { href: '/a' },
  font_size: { pt: 9 },
  google_comment: { id: 'k' },
  google_insert: { id: 'i' },
};

/** A node of any type with what has to be in it, and sometimes more. */
function randomNode(c, types) {
  const type = schema.nodes[c.pick(types)];
  const node = type.createAndFill(ATTRIBUTES[type.name]);
  if (type.isLeaf || c.is(0.4)) return node;
  const last = node.contentMatchAt(node.childCount);
  const more = c.some(() => {
    const next = last.edge(c.below(last.edgeCount)).type;
    return next.isText
      ? schema.text('more')
      : next.createAndFill(ATTRIBUTES[next.name]);
  });
  return node.copy(
    node.content.append(type.create(ATTRIBUTES[type.name], more).content)
  );
}
const ALL = Object.keys(schema.nodes).filter((name) => name !== 'text');
const AROUND = ALL.filter((name) => !schema.nodes[name].isLeaf);

/** What an element stands for, for the original and for our code. */
function randomRule(c, node, nodes) {
  const inner = nodes.filter(
    (other) => other.nodeType === 1 && node.contains(other)
  );
  const inside = c.is(0.5) ? node : c.pick(inner);
  const number = nodes.indexOf(inside);
  const way = c.pick([
    'ignore',
    'skip',
    'skipTo',
    'close',
    'mark',
    'node',
    'node',
    'made',
  ]);
  if (way === 'ignore') return [{ ignore: true }, [way]];
  if (way === 'skip') return [{ skip: true }, [way]];
  if (way === 'skipTo') return [{ skip: inside }, [way, number]];
  if (way === 'close') return [{ closeParent: true }, [way]];
  if (way === 'mark') {
    const name = c.pick(Object.keys(schema.marks));
    return markRule(schema.mark(name, ATTRIBUTES[name]), inside, number);
  }
  const made = randomNode(c, ALL);
  const rule = { node: made.type.name, attrs: made.attrs };
  if (made.type.whitespace === 'pre') rule.preserveWhitespace = 'full';
  if (way === 'made') rule.getContent = () => made.content;
  else rule.contentElement = inside;
  return [rule, way === 'made' ? [way, made] : [way, made, number]];
}
function markRule(mark, contentElement, number) {
  const rule = { mark: mark.type.name, attrs: mark.attrs, contentElement };
  return [rule, ['mark', schema.text('x', [mark]), number]];
}

export function read(c, ask) {
  const findsPlaces = c.is(0.3);
  const root = randomElement(c, findsPlaces && ask.countsBytes);
  const nodes = nodesIn(root);
  const question = { ask: 'read', nodes: written(nodes), html: root.outerHTML };
  const options = {
    preserveWhitespace: c.pick([undefined, undefined, false, true, 'full']),
  };
  question.space = String(options.preserveWhitespace);
  if (c.is(0.2))
    question.from = options.from = c.below(root.childNodes.length + 1);
  if (c.is(0.2))
    question.to = options.to =
      (options.from ?? 0) +
      c.below(root.childNodes.length + 2 - (options.from ?? 0));
  question.slice = !findsPlaces && c.is(0.5);
  const rules = new Map();
  question.rules = nodes.map(() => []);
  if (c.is(0.4)) {
    for (const node of nodes) {
      if (node.nodeType !== 1 || !c.is(0.2)) continue;
      const [rule, ours] = randomRule(c, node, nodes);
      rules.set(node, rule);
      question.rules[nodes.indexOf(node)] = ours;
    }
    options.ruleFromNode = (node) => rules.get(node) ?? null;
  }
  if (question.slice) {
    const slice = parser.parseSlice(root, options);
    equal(ask(question), JSON.stringify(slice.toJSON()), question);
    return;
  }
  if (c.is(0.3)) {
    const top = (options.topNode = question.top = randomNode(c, AROUND));
    if (c.is(0.6))
      options.topMatch = top.contentMatchAt(
        (question.topAt = c.below(top.childCount + 1))
      );
  }
  question.topOpen = options.topOpen = c.is(0.2);
  const places = findsPlaces ? c.some(() => place(c, nodes), 1, 0.7) : [];
  options.findPositions = places.length ? places : undefined;
  question.find = places.map(({ node, offset }) => [
    nodes.indexOf(node),
    offset,
  ]);
  const node = parser.parse(root, options);
  equal(
    ask(question),
    JSON.stringify([node, places.map((one) => one.pos ?? null)]),
    question
  );
}
function place(c, nodes) {
  const node = c.pick(nodes);
  return {
    node,
    offset: c.below(
      (node.nodeType === 1 ? node.childNodes : node.nodeValue).length + 1
    ),
  };
}
