// What the original answers: acorn with JSX, through the bridge that MDX uses, and what MDX does with the result.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const app = createRequire(
  new URL('../../../apps/page/package.json', import.meta.url)
);
/** `require` as a package sees it that `from` can reach. */
const inside = (from, name) => createRequire(from.resolve(name));
const load = (from, name) => import(pathToFileURL(from.resolve(name)).href);

const mdx = inside(app, 'micromark-extension-mdxjs');
const { eventsToAcorn } = await load(
  inside(mdx, 'micromark-extension-mdx-expression'),
  'micromark-util-events-to-acorn'
);
export const acorn = await load(mdx, 'acorn');
const { default: jsx } = await load(mdx, 'acorn-jsx');
const { transform } = app('sucrase');

export const parsers = { plain: acorn.Parser, jsx: acorn.Parser.extend(jsx()) };

/** TSX without its types, but with its JSX. */
export const withoutTypes = (code) =>
  transform(code, {
    transforms: ['typescript', 'jsx'],
    jsxRuntime: 'preserve',
    disableESTransforms: true,
  }).code;

const start = { line: 1, column: 1, offset: 0 };
function parse(source, options) {
  const end = { ...start, column: 1 + source.length, offset: source.length };
  const events = [
    ['enter', { type: 'text', start, end }, { sliceStream: () => [source] }],
  ];
  return eventsToAcorn(source ? events : [], {
    acorn: parsers.jsx,
    acornOptions: { ecmaVersion: 2024, sourceType: 'module', locations: true },
    tokenTypes: ['text'],
    start,
    ...options,
  });
}

const MODULE = /^(Import|ExportAll|ExportDefault|ExportNamed)Declaration$/;

/** The answer of `check` as the original would give it. */
export function check(source, goal, names = []) {
  const before = {
    Expression: '',
    Spread: '({',
    Module: names.length ? `var ${names.join(',')}\n` : '',
  }[goal];
  const options = { prefix: before, suffix: goal === 'Spread' ? '})' : '' };
  let result;
  try {
    result = parse(source, {
      ...options,
      expression: goal !== 'Module',
      allowEmpty: goal === 'Expression',
    });
  } catch (error) {
    if (error.reason === 'Unexpected empty expression')
      return { isBlank: true };
    throw error;
  }
  const { estree, error, swallow } = result;
  if (error) {
    const kind = swallow && goal !== 'Expression' ? 'Unfinished' : 'Wrong';
    return { message: error.message, at: error.pos, kind };
  }
  const misplaced = (message, at) => ({ message, at, kind: 'Misplaced' });
  if (goal === 'Expression') {
    if (!estree.body.length) return { isBlank: true };
    return { value: literal(estree.body[0].expression) };
  }
  if (goal === 'Spread') {
    const { expression } = estree.body[0];
    const [first, second] = expression.properties ?? [];
    if (expression.type !== 'ObjectExpression')
      return misplaced(
        'Unexpected `ExpressionStatement` in code: expected an object spread (`{...spread}`)',
        0
      );
    if (second)
      return misplaced(
        'Unexpected extra content in spread: only a single spread is supported',
        second.start
      );
    if (first && first.type !== 'SpreadElement')
      return misplaced(
        `Unexpected \`${first.type}\` in code: only spread elements are supported`,
        first.start
      );
    return {};
  }
  const body = estree.body.slice(names.length ? 1 : 0);
  const other = body.find((node) => !MODULE.test(node.type));
  if (other)
    return misplaced(
      `Unexpected \`${other.type}\` in code: only import/exports are supported`,
      other.start
    );
  const imports = body
    .filter((node) => node.type === 'ImportDeclaration')
    .flatMap((node) => node.specifiers);
  return { imports: imports.map((specifier) => specifier.local.name) };
}

/** The values that apps/page/src/editor/mdxProps.ts reads. */
function literal(node) {
  const { type, value } = node;
  if (type === 'Literal') {
    if (
      typeof value === 'number'
        ? Number.isFinite(value)
        : ['string', 'boolean'].includes(typeof value)
    )
      return value;
  } else if (type === 'ArrayExpression') {
    const items = node.elements.map((item) =>
      item?.type === 'Literal' ? item.value : undefined
    );
    if (items.every((item) => typeof item === 'string')) return items;
  }
}
