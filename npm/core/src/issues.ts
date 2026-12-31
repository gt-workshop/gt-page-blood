import { classifyDifficulty } from './difficulty.js';
import { errorMessage } from './errors.js';
import { validRange } from './range.js';
import type {
  Analysis,
  PluginList,
  AnalyzedSentence,
  CoreIssue,
  Issue,
  QualifiedType,
  Language,
  Plugin,
  Rule,
} from './contract.js';

function validateNamespace(namespace: string, name: string) {
  if (
    typeof namespace !== 'string' ||
    !namespace.trim() ||
    namespace.includes('.')
  )
    throw new TypeError(errorMessage('invalidNamespace', name));
}

export type LocalPlugin = (analysis: Analysis) => Iterable<CoreIssue>;

/** A locale can run all its sentence rules over a shared set of token runs. */
function localePlugins(language?: Language): LocalPlugin[] {
  const plugins: LocalPlugin[] = [];
  const difficulty = language?.difficulty;
  if (difficulty)
    plugins.push(({ sentences }) => {
      const issues: CoreIssue[] = [];
      for (const { start, end, score, words } of sentences) {
        const type = classifyDifficulty(score, words.length, difficulty);
        if (type)
          issues.push({ type: `difficulty.${type}`, range: { start, end } });
      }
      return issues;
    });
  if (!language?.rules) return plugins;
  const rules = new Map(Object.entries(language.rules) as [string, Rule][]);
  if (!rules.size) return plugins;
  // Resolve identity once, independent of whether rules can run together.
  const codes = new Map<string, QualifiedType>();
  for (const [name, rule] of rules) {
    const namespace = language.ruleNamespace
      ? language.ruleNamespace(name, rule)
      : 'language';
    validateNamespace(namespace, name);
    const code = `${namespace}.${name}` as const;
    if (code === 'difficulty.hard' || code === 'difficulty.veryHard')
      throw new TypeError(errorMessage('reservedRule', code));
    codes.set(name, code);
  }
  const compiled = language.compileRules?.(rules);
  const check =
    compiled ??
    function* (text: string, sentence: AnalyzedSentence) {
      for (const [type, rule] of rules)
        for (const { start, end } of rule(text, sentence))
          yield { type, start, end };
    };
  plugins.push(({ text, sentences }) => {
    const issues: CoreIssue[] = [];
    for (const sentence of sentences) {
      for (const { type, start, end } of check(text, sentence)) {
        const code = codes.get(type);
        if (!code) throw new TypeError(errorMessage('unselectedRule'));
        if (!validRange(text, start, end, sentence.start, sentence.end))
          throw new RangeError(errorMessage('invalidRuleRange', type));
        issues.push({ type: code, range: { start, end } });
      }
    }
    return issues;
  });
  return plugins;
}

export type RegisteredUnitPlugin = {
  index: number;
  plugin: Plugin;
  namespace: string;
  version: (() => string | undefined) | undefined;
};

export function preparePlugins(
  language: Language | undefined,
  plugins: PluginList | undefined
) {
  const scoped: RegisteredUnitPlugin[] = [];
  if (plugins === undefined) return { local: localePlugins(language), scoped };
  if (!Array.isArray(plugins))
    throw new TypeError(errorMessage('invalidPlugins'));
  const names = new Set<string>();
  for (const [index, plugin] of plugins.entries()) {
    const { name, scope, mode, cache, cacheVersion } = plugin ?? {};
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      name.includes('.') ||
      name === 'scoring' ||
      names.has(name) ||
      (cache !== undefined && typeof cache !== 'boolean') ||
      (cacheVersion !== undefined && typeof cacheVersion !== 'string') ||
      (mode !== 'sync' && mode !== 'async') ||
      (typeof scope !== 'function' &&
        !['word', 'sentence', 'paragraph', 'document'].includes(scope))
    )
      throw new TypeError(errorMessage('invalidPlugin'));
    names.add(name);
    const base = { name, scope, cache };
    // Keep configuration stable, except for an explicitly supplied version getter.
    const version =
      cache !== false && 'cacheVersion' in plugin
        ? () => {
            const current = plugin.cacheVersion;
            if (current !== undefined && typeof current !== 'string')
              throw new TypeError(errorMessage('invalidPlugin'));
            return current;
          }
        : undefined;
    if (mode === 'async') {
      const batch = 'runBatch' in plugin;
      if (
        batch
          ? 'run' in plugin || typeof plugin.runBatch !== 'function'
          : typeof plugin.run !== 'function'
      )
        throw new TypeError(errorMessage('invalidPlugin'));
      const { debounce = 0, concurrency } = plugin;
      if (
        !Number.isSafeInteger(debounce) ||
        debounce < 0 ||
        debounce > 2147483647 ||
        (concurrency !== undefined &&
          (!Number.isSafeInteger(concurrency) || concurrency < 1)) ||
        (batch &&
          (!Number.isSafeInteger(plugin.batchSize) || plugin.batchSize < 1))
      )
        throw new RangeError(errorMessage('invalidScheduling'));
      const options = { ...base, mode, debounce, concurrency };
      scoped.push({
        version,
        index,
        namespace: name,
        plugin: batch
          ? {
              ...options,
              batchSize: plugin.batchSize,
              runBatch: plugin.runBatch.bind(plugin),
            }
          : { ...options, run: plugin.run.bind(plugin) },
      });
    } else {
      if (typeof plugin.run !== 'function' || 'runBatch' in plugin)
        throw new TypeError(errorMessage('invalidPlugin'));
      const namespace =
        plugin.namespace === undefined ? name : plugin.namespace;
      validateNamespace(namespace, name);
      scoped.push({
        version,
        index,
        namespace,
        plugin: { ...base, mode, run: plugin.run.bind(plugin) },
      });
    }
  }
  return { local: [], scoped };
}

// Copy before caching so the plugin cannot alter another revision's findings.
function copyData(data: object, name: string): object {
  const stack = new Set<object>();
  function invalid(): never {
    throw new TypeError(errorMessage('invalidData', name));
  }
  function copy(value: unknown): unknown {
    if (
      value === null ||
      typeof value === 'string' ||
      typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value))
    )
      return value;
    if (
      typeof value !== 'object' ||
      stack.has(value) ||
      Object.getOwnPropertySymbols(value).length
    )
      return invalid();
    stack.add(value);
    let clone: object;
    if (Array.isArray(value)) clone = Array.from(value, copy);
    else {
      const prototype = Object.getPrototypeOf(value);
      if (prototype !== null && prototype.constructor?.name !== 'Object')
        return invalid();
      clone = Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, copy(item)])
      );
    }
    stack.delete(value);
    return Object.freeze(clone);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data))
    return invalid();
  return copy(data) as object;
}

export function collectIssues(
  text: string,
  name: string,
  findings: Iterable<Issue>
): CoreIssue[] {
  const issues: CoreIssue[] = [];
  if (
    !findings ||
    typeof findings !== 'object' ||
    typeof findings[Symbol.iterator] !== 'function'
  )
    throw new TypeError(errorMessage('invalidPluginResult', name));
  for (const { type, range, data } of findings) {
    if (typeof type !== 'string' || !type.trim() || type.includes('.'))
      throw new TypeError(errorMessage('invalidIssueType'));
    if (!range || !validRange(text, range.start, range.end))
      throw new RangeError(errorMessage('invalidRange', type));
    const issue: CoreIssue = {
      type: `${name}.${type}`,
      range: { start: range.start, end: range.end },
    };
    if (data !== undefined) issue.data = copyData(data, name);
    issues.push(issue);
  }
  return issues;
}

export function compareIssues(a: CoreIssue, b: CoreIssue) {
  return a.range.start - b.range.start || b.range.end - a.range.end;
}

export function runPlugins(
  plugins: readonly LocalPlugin[],
  analysis: Analysis
) {
  const issues: CoreIssue[] = [];
  for (const plugin of plugins)
    for (const issue of plugin(analysis)) issues.push(issue);
  return issues.sort(compareIssues);
}
