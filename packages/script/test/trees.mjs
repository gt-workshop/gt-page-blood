// Our trees and acorn's in one shape, `[kind, start, end, ...parts]`, to compare them.

const OPERATORS = Object.fromEntries(
  `Add + Subtract - Multiply * Divide / Remainder % Power ** BitAnd & BitOr | BitXor ^ ShiftLeft << ShiftRight >>
  ShiftRightUnsigned >>> Equal == NotEqual != Same === NotSame !== Less < LessEqual <= Greater > GreaterEqual >= In in
  InstanceOf instanceof And && Or || Coalesce ?? Not ! BitNot ~ TypeOf typeof Void void Delete delete Increment ++ Decrement --`
    .match(/\w+ +\S+/g)
    .map((pair) => pair.split(/ +/))
);

/** A tree of `script.syntax`. */
export function ours(tree, top) {
  const list = (ids) => ids.map(go);
  const parts = {
    Regex: (n) => [n.pattern, n.flags],
    BigInt: (n) => [BigInt(n._0)],
    Template: (n) => [n.texts.map((t) => [t.text, t.raw]), list(n.values)],
    Tagged: (n) => [go(n.tag), go(n.template)],
    Function: ({ _0: f }) => [
      go(f.name),
      list(f.params),
      go(f.body),
      f.isAsync,
      f.isGenerator,
      f.shape === 'Arrow',
      f.isDeclaration,
    ],
    Class: ({ _0: c }) => [
      go(c.name),
      go(c.parent),
      list(c.members),
      c.isDeclaration,
    ],
    Unary: (n) => [OPERATORS[n.op], go(n.value)],
    Update: (n) => [OPERATORS[n.op], n.prefix, go(n.target)],
    Binary: (n) => [OPERATORS[n.op], go(n.left), go(n.right)],
    Logical: (n) => [OPERATORS[n.op], go(n.left), go(n.right)],
    Assign: (n) => [
      `${n.op ? OPERATORS[n.op] : ''}=`,
      go(n.target),
      go(n.value),
    ],
    Conditional: (n) => [go(n.condition), go(n.yes), go(n.no)],
    Call: (n) => [go(n.callee), list(n.arguments), n.optional],
    New: (n) => [go(n.callee), list(n.arguments)],
    Import: (n) => [go(n.source)],
    Member: (n) => [go(n.object), go(n.property), n.computed, n.optional],
    Yield: (n) => [go(n.value), n.delegate],
    Default: (n) => [go(n.target), go(n.value)],
    Property: (n) => [go(n.key), go(n.value), n.kind, n.computed],
    Method: (n) => [go(n.key), go(n.value), n.kind, n.computed, n.isStatic],
    Field: (n) => [go(n.key), go(n.value), n.computed, n.isStatic],
    If: (n) => [go(n.condition), go(n.yes), go(n.no)],
    For: (n) => [go(n.start), go(n.condition), go(n.step), go(n.body)],
    ForIn: (n) => [go(n.target), go(n.object), go(n.body)],
    ForOf: (n) => [go(n.target), go(n.list), go(n.body), n.isAwait],
    While: (n) => [go(n.condition), go(n.body)],
    DoWhile: (n) => [go(n.condition), go(n.body)],
    Try: (n) => [go(n.block), go(n.error), go(n.handler), go(n.finalizer)],
    Switch: (n) => [
      go(n.value),
      n.cases.map((c) => [go(c.condition), list(c.body)]),
    ],
    Labeled: (n) => [n.label, go(n.body)],
    Variables: (n) => [n.kind.toLowerCase(), list(n.items)],
    Variable: (n) => [go(n.target), go(n.value)],
    With: (n) => [go(n.object), go(n.body)],
  };
  const PLAIN = new Set([
    'Name',
    'PrivateName',
    'Bool',
    'Number',
    'Text',
    'Break',
    'Continue',
    'ImportNames',
  ]);
  function go(id) {
    if (id === undefined) return;
    const node = tree.nodes[id];
    const kind = node.$ ?? node;
    const at = [kind, tree.starts[id], tree.ends[id]];
    if (typeof node === 'string') return at;
    if (parts[kind]) return [...at, ...parts[kind](node)];
    const value = node._0;
    if (PLAIN.has(kind)) return [...at, value];
    return [...at, Array.isArray(value) ? list(value) : go(value)];
  }
  return go(top);
}

const KINDS = {
  init: 'Value',
  get: 'Get',
  set: 'Set',
  constructor: 'Constructor',
  method: 'Method',
};
const body = (n) => [go(n.body)];
const list = (nodes) => nodes.map(go);
const fn = (n) => [
  go(n.id),
  list(n.params),
  go(n.body),
  n.async,
  n.generator,
  n.type === 'ArrowFunctionExpression',
  n.type === 'FunctionDeclaration',
];
const classOf = (n) => [
  go(n.id),
  go(n.superClass),
  list(n.body.body),
  n.type === 'ClassDeclaration',
];
const binary = (n) => [n.operator, go(n.left), go(n.right)];
const theirs = {
  Program: ['Program', (n) => [list(n.body)]],
  Identifier: ['Name', (n) => [n.name]],
  PrivateIdentifier: ['PrivateName', (n) => [n.name]],
  ThisExpression: ['This'],
  Super: ['Super'],
  TemplateLiteral: [
    'Template',
    (n) => [
      n.quasis.map((q) => [q.value.cooked ?? undefined, q.value.raw]),
      list(n.expressions),
    ],
  ],
  TaggedTemplateExpression: ['Tagged', (n) => [go(n.tag), go(n.quasi)]],
  ArrayExpression: ['Array', (n) => [list(n.elements)]],
  ObjectExpression: ['Object', (n) => [list(n.properties)]],
  FunctionExpression: ['Function', fn],
  FunctionDeclaration: ['Function', fn],
  ArrowFunctionExpression: ['Function', fn],
  ClassExpression: ['Class', classOf],
  ClassDeclaration: ['Class', classOf],
  UnaryExpression: ['Unary', (n) => [n.operator, go(n.argument)]],
  UpdateExpression: ['Update', (n) => [n.operator, n.prefix, go(n.argument)]],
  BinaryExpression: ['Binary', binary],
  LogicalExpression: ['Logical', binary],
  AssignmentExpression: ['Assign', binary],
  ConditionalExpression: [
    'Conditional',
    (n) => [go(n.test), go(n.consequent), go(n.alternate)],
  ],
  CallExpression: [
    'Call',
    (n) => [go(n.callee), list(n.arguments), n.optional],
  ],
  NewExpression: ['New', (n) => [go(n.callee), list(n.arguments)]],
  MemberExpression: [
    'Member',
    (n) => [go(n.object), go(n.property), n.computed, n.optional],
  ],
  ChainExpression: ['Chain', (n) => [go(n.expression)]],
  SequenceExpression: ['Sequence', (n) => [list(n.expressions)]],
  ParenthesizedExpression: ['Paren', (n) => [go(n.expression)]],
  SpreadElement: ['Spread', (n) => [go(n.argument)]],
  YieldExpression: ['Yield', (n) => [go(n.argument), n.delegate]],
  AwaitExpression: ['Await', (n) => [go(n.argument)]],
  ImportExpression: ['Import', (n) => [go(n.source)]],
  ObjectPattern: ['ObjectPattern', (n) => [list(n.properties)]],
  ArrayPattern: ['ArrayPattern', (n) => [list(n.elements)]],
  AssignmentPattern: ['Default', (n) => [go(n.left), go(n.right)]],
  RestElement: ['Rest', (n) => [go(n.argument)]],
  Property: [
    'Property',
    (n) => [
      go(n.key),
      go(n.value),
      n.method ? 'Method' : KINDS[n.kind],
      n.computed,
    ],
  ],
  MethodDefinition: [
    'Method',
    (n) => [go(n.key), go(n.value), KINDS[n.kind], n.computed, n.static],
  ],
  PropertyDefinition: [
    'Field',
    (n) => [go(n.key), go(n.value), n.computed, n.static],
  ],
  StaticBlock: ['StaticBlock', (n) => [list(n.body)]],
  BlockStatement: ['Block', (n) => [list(n.body)]],
  EmptyStatement: ['Empty'],
  DebuggerStatement: ['Debugger'],
  ExpressionStatement: ['Expression', (n) => [go(n.expression)]],
  IfStatement: ['If', (n) => [go(n.test), go(n.consequent), go(n.alternate)]],
  ForStatement: [
    'For',
    (n) => [go(n.init), go(n.test), go(n.update), go(n.body)],
  ],
  ForInStatement: ['ForIn', (n) => [go(n.left), go(n.right), go(n.body)]],
  ForOfStatement: [
    'ForOf',
    (n) => [go(n.left), go(n.right), go(n.body), n.await],
  ],
  WhileStatement: ['While', (n) => [go(n.test), go(n.body)]],
  DoWhileStatement: ['DoWhile', (n) => [go(n.test), go(n.body)]],
  ReturnStatement: ['Return', (n) => [go(n.argument)]],
  ThrowStatement: ['Throw', (n) => [go(n.argument)]],
  BreakStatement: ['Break', (n) => [n.label?.name]],
  ContinueStatement: ['Continue', (n) => [n.label?.name]],
  TryStatement: [
    'Try',
    (n) => [
      go(n.block),
      go(n.handler?.param),
      go(n.handler?.body),
      go(n.finalizer),
    ],
  ],
  SwitchStatement: [
    'Switch',
    (n) => [
      go(n.discriminant),
      n.cases.map((c) => [go(c.test), list(c.consequent)]),
    ],
  ],
  LabeledStatement: ['Labeled', (n) => [n.label.name, ...body(n)]],
  VariableDeclaration: ['Variables', (n) => [n.kind, list(n.declarations)]],
  VariableDeclarator: ['Variable', (n) => [go(n.id), go(n.init)]],
  WithStatement: ['With', (n) => [go(n.object), go(n.body)]],
  ImportDeclaration: [
    'ImportNames',
    (n) => [n.specifiers.map((s) => s.local.name)],
  ],
  ExportAllDeclaration: ['ExportAll'],
  ExportDefaultDeclaration: ['ExportDefault', (n) => [go(n.declaration)]],
  ExportNamedDeclaration: ['ExportNames', (n) => [go(n.declaration)]],
  JSXElement: ['Element'],
  JSXFragment: ['Element'],
};
function go(node) {
  if (!node) return;
  const at = [node.start, node.end];
  if (node.type === 'MetaProperty')
    return [node.meta.name === 'new' ? 'NewTarget' : 'ImportMeta', ...at];
  if (node.type !== 'Literal') {
    const [kind, parts = () => []] = theirs[node.type];
    return [kind, ...at, ...parts(node)];
  }
  const { regex, bigint, value } = node;
  if (regex) return ['Regex', ...at, regex.pattern, regex.flags];
  if (bigint) return ['BigInt', ...at, BigInt(bigint)];
  if (value === null) return ['Null', ...at];
  return [
    { string: 'Text', number: 'Number', boolean: 'Bool' }[typeof value],
    ...at,
    value,
  ];
}
/** A tree of acorn. */
export const acorns = go;
