import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const vague = [
  /^(?:oops|something went wrong)\b/i,
  /^(?:an? |the )?(?:unknown |unexpected |internal |generic |server )*(?:error|failure)(?: occurred)?[.!?]*$/i,
  /^(?:(?:(?:operation|request|action) )?failed|unknown|invalid(?: (?:value|input|request|data|response|document))?)[.!?]*$/i,
  /^(?:please )?(?:try again(?: later)?|retry|contact support)[.!?]*$/i,
  /^you (?:failed|forgot|didn['’]t)\b/i,
];
const fields = new Set(['whatHappened', 'why', 'reassurance', 'fix', 'wayOut']);
const guidance = 'Use a structured message from the error catalog.';

export function checkErrors(file: string, text: string) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const errors: string[] = [];
  function report(node: ts.Node, reason: string) {
    const { line, character } = source.getLineAndCharacterOfPosition(
      node.getStart()
    );
    errors.push(`${file}:${line + 1}:${character + 1} ${reason}`);
  }

  function checkEntry(entry: ts.ObjectLiteralElementLike) {
    if (
      !ts.isPropertyAssignment(entry) ||
      !ts.isObjectLiteralExpression(entry.initializer)
    ) {
      report(
        entry,
        'Write an error object with whatHappened and a fix or wayOut.'
      );
      return;
    }
    const seen = new Set<string>();
    for (const field of entry.initializer.properties) {
      if (
        !ts.isPropertyAssignment(field) ||
        !ts.isIdentifier(field.name) ||
        !fields.has(field.name.text) ||
        !ts.isStringLiteralLike(field.initializer)
      ) {
        report(
          field,
          'Use a named error field with a literal, translatable sentence.'
        );
        continue;
      }
      const value = field.initializer.text;
      seen.add(field.name.text);
      if (
        !/\p{L}/u.test(value) ||
        value !== value.trim() ||
        !/[.!?]$/.test(value)
      )
        report(field, 'Write a complete sentence with final punctuation.');
      else if (vague.some((pattern) => pattern.test(value)))
        report(
          field,
          'Name the specific problem or recovery action without blaming the reader.'
        );
    }
    if (!seen.has('whatHappened')) report(entry, 'Explain whatHappened.');
    if (!seen.has('fix') && !seen.has('wayOut'))
      report(entry, 'Give the reader a fix or wayOut.');
  }

  function checkText(value: ts.Expression, clearable = false) {
    if (ts.isConditionalExpression(value)) {
      checkText(value.whenTrue, clearable);
      checkText(value.whenFalse, clearable);
    } else if (
      ts.isBinaryExpression(value) &&
      [
        ts.SyntaxKind.PlusToken,
        ts.SyntaxKind.QuestionQuestionToken,
        ts.SyntaxKind.BarBarToken,
        ts.SyntaxKind.AmpersandAmpersandToken,
      ].includes(value.operatorToken.kind)
    ) {
      checkText(value.left);
      checkText(value.right, clearable);
    } else if (
      ts.isParenthesizedExpression(value) ||
      ts.isAsExpression(value)
    ) {
      checkText(value.expression, clearable);
    } else if (
      ts.isPropertyAccessExpression(value) &&
      value.name.text === 'message'
    ) {
      report(value, 'Use a catalog fallback for unexpected errors.');
    } else if (
      ts.isTemplateExpression(value) ||
      (ts.isStringLiteralLike(value) && !(clearable && !value.text.trim()))
    ) {
      report(value, guidance);
    } else if (
      ts.isCallExpression(value) &&
      value.expression.getText() === 'formatMessage'
    ) {
      if (value.arguments[0]) checkText(value.arguments[0]);
    }
  }

  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.initializer) {
      const init = node.initializer;
      const typed =
        ts.isSatisfiesExpression(init) &&
        init.type.getText() === 'ErrorCatalog';
      const value = ts.isSatisfiesExpression(init) ? init.expression : init;
      const data = ts.isAsExpression(value) ? value.expression : value;
      if (typed) {
        if (!ts.isObjectLiteralExpression(data))
          report(data, 'Use a plain error catalog.');
        else data.properties.forEach(checkEntry);
        return;
      }
      if (
        /errors$/i.test(node.name.getText()) &&
        (ts.isObjectLiteralExpression(data) ||
          file.endsWith('messages.en-US.ts'))
      ) {
        report(node, 'Declare error groups with satisfies ErrorCatalog.');
        return;
      }
    }

    if (ts.isThrowStatement(node)) checkText(node.expression);
    if (
      ts.isPropertyAssignment(node) &&
      (ts.isIdentifier(node.name) || ts.isStringLiteralLike(node.name)) &&
      /^(?:error|.*Error)$/.test(node.name.text)
    )
      checkText(node.initializer);
    if (
      ts.isJsxElement(node) &&
      node.openingElement.attributes.properties.some(
        (prop) =>
          ts.isJsxAttribute(prop) &&
          prop.name.getText() === 'role' &&
          prop.initializer &&
          ts.isStringLiteralLike(prop.initializer) &&
          prop.initializer.text === 'alert'
      )
    ) {
      for (const child of node.children) {
        if (ts.isJsxText(child) && child.text.trim()) report(child, guidance);
        if (ts.isJsxExpression(child) && child.expression)
          checkText(child.expression, true);
      }
    }
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      const callee = node.expression;
      const name = ts.isPropertyAccessExpression(callee)
        ? callee.name.text
        : ts.isIdentifier(callee)
          ? callee.text
          : '';
      const arg = node.arguments?.[0];
      // GoogleError takes a checked catalog key, not message text.
      if (
        (name === 'formatError' || name === 'formatErrors') &&
        arg &&
        ts.isObjectLiteralExpression(arg)
      ) {
        report(arg, guidance);
      } else if (/^(?:[A-Z]\w*)?Error$/.test(name) && name !== 'GoogleError') {
        if (!arg) report(node, guidance);
        else checkText(arg);
      } else if (arg && /^(?:set|on)\w*Error$/.test(name)) {
        checkText(arg, true);
      } else if (
        arg &&
        (name === 'reject' || (name === 'error' && ts.isIdentifier(callee)))
      ) {
        checkText(arg);
      } else if (name === 'userMessage' && node.arguments?.[1]) {
        checkText(node.arguments[1]);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return errors;
}

/** In Blood, a catalog is an enum with a `message` method that has a text for
 * each variant: what happened, and then how to fix it. */
export function checkBloodErrors(file: string, text: string) {
  const errors: string[] = [];
  let inside = false;
  for (const [index, line] of text.split('\n').entries()) {
    if (/^(?:pub )?fn \w+\.message\(/.test(line)) inside = true;
    else if (line.startsWith('}')) inside = false;
    const message = inside && line.match(/=> "(.*)"$/)?.[1];
    if (typeof message !== 'string') continue;
    const report = (reason: string) =>
      errors.push(`${file}:${index + 1}:${line.indexOf('"') + 1} ${reason}`);
    const sentences = message.split(/(?<=[.!?]) (?=\p{Lu})/u);
    if (message !== message.trim() || !/[.!?]$/.test(message))
      report('Write complete sentences with final punctuation.');
    if (sentences.length < 2)
      report('Explain what happened, and then give the reader a fix.');
    if (sentences.some((part) => vague.some((pattern) => pattern.test(part))))
      report(
        'Name the specific problem or recovery action without blaming the reader.'
      );
  }
  return errors;
}

/** A `texts.Problem` that Blood code writes down, from its first brace on. */
const problem = /\bProblem (?=\{\s*happened: )/g;
/** What is in a string. An expression in it, as in `${key("C")}`, can have strings of its own. */
const content = /(?:[^"\\$]|\\.|\$(?!\{)|\$\{(?:[^{}"]|"[^"]*")*\})*/.source;
const field = new RegExp(`(\\w+): "(${content})"`, 'g');
const stringOrBrace = new RegExp(`"${content}"|[{}]`, 'g');

/** What the app says in Blood is a `texts.Problem`, whose fields are those of an error catalog. */
export function checkProblems(file: string, text: string) {
  const errors: string[] = [];
  for (const start of text.matchAll(problem)) {
    const at = start.index + start[0].length;
    const body = upToBrace(text, at);
    const report = (offset: number, reason: string) => {
      const before = text.slice(0, at + offset).split('\n');
      errors.push(
        `${file}:${before.length}:${before.at(-1)!.length + 1} ${reason}`
      );
    };
    for (const { 2: value, index } of body.matchAll(field)) {
      if (
        !/\p{L}/u.test(value) ||
        value !== value.trim() ||
        !/[.!?]$/.test(value)
      )
        report(index, 'Write a complete sentence with final punctuation.');
      else if (vague.some((pattern) => pattern.test(value)))
        report(
          index,
          'Name the specific problem or recovery action without blaming the reader.'
        );
    }
    // These can be there by name alone, or come from another problem.
    if (!/\b(?:fix|otherwise)\b\s*[:,}]|\.\.\w/.test(body))
      report(0, 'Give the reader a fix or otherwise.');
  }
  return errors;
}

/** The text from the brace at `start` to the one that closes it. Those in strings don't count. */
function upToBrace(text: string, start: number) {
  let depth = 0;
  for (const { 0: found, index } of text.slice(start).matchAll(stringOrBrace)) {
    if (found === '{') depth++;
    if (found === '}' && !--depth) return text.slice(start, start + index + 1);
  }
  return text.slice(start);
}

if (import.meta.main) {
  const roots = process.argv.slice(2);
  if (!roots.length) throw new Error('Pass a source directory to check.');
  for (const root of roots) {
    const files = globSync('**/*.{ts,tsx,mts,cts,blood}', { cwd: root });
    if (!files.length) throw new Error(`No sources found in ${root}.`);
    for (const path of files) {
      if (/\.gen\.ts$|_tests\.blood$/.test(path)) continue;
      const file = join(root, path);
      const checks = path.endsWith('.blood')
        ? [checkBloodErrors, checkProblems]
        : [checkErrors];
      const text = readFileSync(file, 'utf8');
      for (const error of checks.flatMap((check) => check(file, text))) {
        console.error(error);
        process.exitCode = 1;
      }
    }
  }
}
