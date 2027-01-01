import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkBloodErrors,
  checkErrors,
  checkProblems,
} from './check-errors.mts';

for (const file of [
  'apps/page/src/editor/messages.en-US.ts',
  'npm/core/src/errors.ts',
]) {
  test(`lint requires structured errors with specific recovery steps in ${file}`, () => {
    const catalog = (entry: string) =>
      checkErrors(
        file,
        `const errors = { save: ${entry} } as const satisfies ErrorCatalog;`
      );
    const problem = "whatHappened: 'The draft didn’t save.'";
    assert.deepEqual(
      catalog('{' + problem + ", wayOut: 'Download a copy.'}"),
      []
    );
    for (const bad of [
      "'Save failed.'",
      "{fix: 'Save the document.'}",
      '{' + problem + '}',
      '{' + problem + ", fix: '  '}",
      '{' + problem + ", fix: 'Try again.'}",
      '{' + problem + ', fix: reason.message}',
      '{' + problem + ", fix: 'Check your connection'}",
      "{whatHappened: 'Oops!', fix: 'Check your connection.'}",
      "{whatHappened: 'Failed.', fix: 'Check your connection.'}",
      "{whatHappened: '...', fix: 'Check your connection.'}",
      "{whatHappened: 'Something went wrong.', fix: 'Check your connection.'}",
      "{whatHappened: 'You forgot to sign in.', fix: 'Sign in.'}",
    ]) {
      assert.ok(catalog(bad)[0]?.startsWith(file + ':1:'), bad);
    }
    assert.match(
      checkErrors(
        file,
        "const errors = { bad: 'Invalid locale' } as const;"
      ).join(' '),
      /satisfies ErrorCatalog/
    );
  });
}

test('a Blood catalog says what happened and how to fix it', () => {
  const lint = (message: string) =>
    checkBloodErrors(
      'errors.blood',
      `/// Says what happened.
fn Problem.message(problem: Problem) -> str {
    match problem {
        .Bad => ${JSON.stringify(message)}
    }
}

priv fn other() -> str { match x { .Bad => "Oops" } }`
    );
  assert.deepEqual(lint('The locale is not valid. Use a BCP 47 tag.'), []);
  for (const bad of [
    'The locale is not valid.',
    'The locale is not valid. Use a BCP 47 tag',
    'Invalid value. Use a BCP 47 tag.',
    'You forgot the locale. Use a BCP 47 tag.',
    'The locale is not valid. Try again.',
  ])
    assert.match(lint(bad).join(' '), /^errors\.blood:4:17 /, bad);
});

test('what the app says in Blood names the problem and a next step', () => {
  const lint = (problem: string) =>
    checkProblems(
      'texts.blood',
      `\npub const FULL: texts.Problem = ${problem}`
    );
  for (const good of [
    'texts.Problem { happened: "The draft wasn’t saved.", fix: "Free up space." }',
    'Problem {\n    happened: "The draft wasn’t saved.", why: "The disk is full."\n    otherwise: "Download it."\n}',
    'texts.Problem { happened: "No {braces} or \\"quotes\\" count.", fix: "Press ${key(p, "C")}." }',
    'texts.Problem { happened: name_of(file), fix }, texts.Problem { ..old, why: "No." }',
    'styles.Problem { line: 3 }',
  ])
    assert.deepEqual(lint(good), [], good);
  for (const [bad, place] of [
    ['texts.Problem { happened: "The draft wasn’t saved." }', '2:47'],
    [
      'texts.Problem { happened: "Something went wrong.", fix: "Reload." }',
      '2:49',
    ],
    [
      'texts.Problem {\n    happened: "The draft wasn’t saved.", fix: "Try again."\n}',
      '3:42',
    ],
    [
      'texts.Problem { happened: "The draft wasn’t saved", fix: "Free up space." }',
      '2:49',
    ],
  ])
    assert.match(
      lint(bad).join(' '),
      new RegExp(`^texts\\.blood:${place} [^:]+$`),
      bad
    );
});

test('grader exceptions must use catalog messages and can preserve a cause', () => {
  const lint = (code: string) => checkErrors('npm/core/src/locale.ts', code);
  assert.deepEqual(
    lint("throw new RangeError(errorMessage('invalidLocale'), { cause });"),
    []
  );
  for (const bad of [
    "throw new TypeError('Invalid locale');",
    'throw new RangeError(`Invalid ${kind}`);',
    'throw new TypeError(cause.message);',
  ])
    assert.match(lint(bad).join(' '), /locale\.ts:1:\d+ /, bad);
});

test('lint rejects hard-coded failures and raw exception messages at the point of display', () => {
  const lint = (code: string) => checkErrors('src/workspace/Example.tsx', code);
  for (const bad of [
    "throw new Error('Oops');",
    'throw Error();',
    "throw 'Failed';",
    "reject('Request failed');",
    'throw new UserError(`Could not save ${name}`);',
    "return {error: failed ? 'Error' : errors.save};",
    "error('Failed', 400);",
    "onError(formatMessage('Failed {file}', { file }));",
    'setError(err.message);',
    'throw new UserError(err.message);',
    'return {error: err.message};',
    "setError(formatError({whatHappened: 'Oops!', fix: 'Try again.'}));",
    "setError(userMessage(err, 'Oops'));",
    "const text = <p role='alert'>Invalid document</p>;",
  ])
    assert.ok(lint(bad).length > 0, bad);
  assert.deepEqual(
    lint(`
    const title = 'Save changes';
    setError('');
    setError(userMessage(err, errors.save));
    throw new UserError(errors.save, {cause: err});
    const alert = <p role="alert">{errors.save}</p>;
  `),
    []
  );
});
