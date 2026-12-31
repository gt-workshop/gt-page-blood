import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const graderTypes = [
  'GradeOptions',
  'GraderOptions',
  'GradingSession',
  'LocaleResolution',
  'ReadabilityResult',
  'SessionSnapshot',
];
const pluginTypes = ['DifficultyOptions', 'Issue', 'Plugin', 'PluginContext'];
const helpers = ['definePlugin', 'passages', 'sentenceDifficulty'];

// Keep this contract independent of the manifests and generated declarations.
const api = {
  'gt-grader': {
    '.': { runtime: ['Grader', 'grade'], types: graderTypes },
    './plugins': {
      runtime: [
        ...helpers,
        'adverb',
        'complex',
        'defaultDifficulty',
        'defaultPlugins',
        'filler',
        'hiddenAction',
        'intensifier',
        'negativeOrIndirect',
        'passive',
        'qualifier',
        'weakVerbUse',
      ],
      types: pluginTypes,
    },
  },
  '@gt-grader/core': {
    '.': {
      runtime: [...helpers, 'Grader', 'defineLanguage', 'defineSegmenter'],
      types: [
        ...graderTypes,
        ...pluginTypes,
        'AsyncPlugin',
        'BatchPlugin',
        'Counts',
        'GraderScoring',
        'IncrementalContext',
        'Language',
        'Rule',
        'Scope',
        'Segmenter',
        'SentenceSpan',
        'SessionOptions',
        'SyncPlugin',
        'TextRange',
        'WordSpan',
      ],
    },
  },
  '@gt-grader/en-us': {
    '.': { runtime: ['enUS', 'issueLabels'], types: ['Sentence', 'Word'] },
  },
  '@gt-grader/en': {
    '.': {
      runtime: ['defineEnglish', 'en'],
      types: ['Dialect', 'DialectTerms', 'DialectWording'],
    },
    './segmenter': {
      runtime: ['normalizeWord', 'segment'],
      types: ['Sentence', 'Word'],
    },
  },
};

export async function checkPublicApi(root, pkg) {
  const paths = api[pkg.name];
  assert.deepEqual(Object.keys(pkg.exports).sort(), Object.keys(paths).sort());
  const files = Object.values(pkg.exports).map(({ types }) =>
    join(root, types)
  );
  const program = ts.createProgram(files, {
    module: ts.ModuleKind.NodeNext,
    noLib: true,
    types: [],
  });
  const checker = program.getTypeChecker();
  for (const [path, { runtime, types }] of Object.entries(paths)) {
    const name = pkg.name + path.slice(1);
    const entry = pkg.exports[path];
    const base = path === '.' ? 'index' : path.slice(2);
    assert.deepEqual(entry, {
      types: './dist/' + base + '.d.ts',
      default: './dist/' + base + '.js',
    });
    const js = await import(pathToFileURL(join(root, entry.default)).href);
    assert.deepEqual(Object.keys(js).sort(), [...runtime].sort(), name);

    // Resolve aliases and re-exports, including types erased at runtime.
    const file = program.getSourceFile(join(root, entry.types));
    const symbols = checker.getExportsOfModule(
      checker.getSymbolAtLocation(file)
    );
    assert.deepEqual(
      symbols.map((symbol) => symbol.name).sort(),
      [...runtime, ...types].sort(),
      entry.types + ' in ' + name
    );
    for (const symbol of symbols) {
      const target =
        symbol.flags & ts.SymbolFlags.Alias
          ? checker.getAliasedSymbol(symbol)
          : symbol;
      const label = name + ' export ' + symbol.name;
      assert.equal(
        Boolean(target.flags & ts.SymbolFlags.Value),
        runtime.includes(symbol.name),
        label
      );
      // Grader is a class, so it is both a constructor and a type.
      assert.equal(
        Boolean(target.flags & ts.SymbolFlags.Type),
        types.includes(symbol.name) || symbol.name === 'Grader',
        label
      );
    }
  }
}
