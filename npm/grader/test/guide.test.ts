// Every example of the guides runs, TypeScript takes it, and it gives the results that stand beside it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { inspect } from 'node:util';
import ts from 'typescript';

const root = join(import.meta.dirname, '../../..');
const guides = [
  'README.md',
  ...['index', 'api', 'checks'].map(
    (page) => `apps/docs/content/grader/${page}.md`
  ),
  ...['core', 'en', 'en_us', 'grader'].map((name) => `npm/${name}/README.md`),
];

type Example = { guide: string; line: number; code: string };
const examples = guides.flatMap((guide): Example[] => {
  const text = readFileSync(join(root, guide), 'utf8');
  const own = [...text.matchAll(/^```[jt]s\n([^]*?)^```$/gm)].map((match) => ({
    guide,
    line: text.slice(0, match.index).split('\n').length + 1,
    code: match[1]!,
  }));
  // One without imports goes on with the grader of the glossary.
  const glossary = own.find(({ code }) => code.includes("name: 'glossary'"));
  return own.map((example) =>
    example.code.startsWith('import') || !glossary
      ? example
      : { ...example, code: glossary.code + example.code }
  );
});

/** What a result looks like. Other comments explain something. */
const RESULT = /^(?:[[{'"\d]|null$|about )/;
/** The code of an example, which reports each result that it names with what has really come out. */
function checked(code: string) {
  const out: string[] = [];
  const lines = code.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const [, statement = '', beside] = /^(.*?)(?:\s*\/\/ (.*))?$/.exec(
      lines[i]!
    )!;
    let result = beside;
    // A longer one stands below.
    if (!beside && /[;}]$/.test(statement)) {
      const below: string[] = [];
      while (lines[i + 1]?.trim().startsWith('// '))
        below.push(lines[++i]!.trim().slice(3));
      if (below.length) result = below.join('\n');
    }
    const logs = /^\s*console\.log\(|^\}$/.test(statement);
    const name = /^\s*const (\w+) = .*;$/.exec(statement)?.[1];
    const value = name ?? /^\s*([^\s{}].*);$/.exec(statement)?.[1];
    if (result === undefined || (!logs && !RESULT.test(result)))
      out.push(statement);
    else if (logs) out.push(statement, `logged(${JSON.stringify(result)});`);
    else if (name)
      out.push(statement, `holds(${name}, ${JSON.stringify(result)});`);
    else out.push(`holds(${value}, ${JSON.stringify(result)});`);
  }
  return out.join('\n');
}

const plain = (text: string) => text.replaceAll(/\s/g, '');
const written = (value: unknown) =>
  typeof value === 'string'
    ? value
    : inspect(value, { depth: null, breakLength: Infinity });

const PREFIX = 'guide:';
let running: { code: string; log: unknown[][]; results: number } | undefined;
Object.assign(globalThis, {
  guideConsole: {
    log: (...values: unknown[]) => running!.log.push(values),
    error: (...values: unknown[]) => assert.fail(values.map(String).join(' ')),
  },
  logged(result: string) {
    const said = running!.log.splice(0).map((one) => one.map(written));
    assert.equal(
      plain(said.map((one) => one.join(' ')).join('\n')),
      plain(result.replace(/^'(.*)'$/, '$1'))
    );
    running!.results++;
  },
  holds(value: unknown, result: string) {
    const [, about] = /^about ([\d.]+)$/.exec(result) ?? [];
    if (about) assert.ok(Math.abs(Number(value) - Number(about)) < 0.01);
    else
      assert.equal(
        plain(inspect(value, { depth: null, breakLength: Infinity })),
        plain(result).replace(/^"(.*)"$/, '"$1"')
      );
    running!.results++;
  },
});
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith(PREFIX))
      return { url: specifier, shortCircuit: true };
    // An example finds the packages that are built here.
    return context.parentURL?.startsWith(PREFIX)
      ? next(specifier, { ...context, parentURL: import.meta.url })
      : next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith(PREFIX)) return next(url, context);
    return {
      format: 'module-typescript',
      source: `const console = guideConsole;\n${running!.code}`,
      shortCircuit: true,
    };
  },
});

test('every example gives the results beside it', async () => {
  let results = 0;
  for (const [i, { guide, line, code }] of examples.entries()) {
    running = { code: checked(code), log: [], results: 0 };
    try {
      await import(`${PREFIX}${i}`);
    } catch (cause) {
      throw new Error(`${guide}:${line} doesn’t do what it says`, { cause });
    }
    results += running.results;
  }
  assert.ok(examples.length >= 40, `There are only ${examples.length}`);
  assert.ok(results >= 50, `Only ${results} results stand there`);
});

test('TypeScript takes every example', () => {
  const files = new Map(
    examples.map(({ guide, line, code }) => [
      join(import.meta.dirname, `${guide.replaceAll(/\W/g, '-')}-${line}.ts`),
      `${code}\nexport {};\n`,
    ])
  );
  const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    target: ts.ScriptTarget.ES2022,
    types: ['node'],
  };
  const host = ts.createCompilerHost(options);
  const { fileExists, readFile, getSourceFile } = host;
  host.fileExists = (name) => files.has(name) || fileExists(name);
  host.readFile = (name) => files.get(name) ?? readFile(name);
  host.getSourceFile = (name, version, ...rest) =>
    files.has(name)
      ? ts.createSourceFile(name, files.get(name)!, version)
      : getSourceFile(name, version, ...rest);
  host.getCurrentDirectory = () => dirname(import.meta.dirname);
  const program = ts.createProgram([...files.keys()], options, host);
  assert.equal(
    ts.formatDiagnostics(ts.getPreEmitDiagnostics(program), host),
    ''
  );
});
