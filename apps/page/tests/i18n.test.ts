import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { adverb, defaultPlugins } from 'gt-grader/plugins';
import { formatMessage, locale } from '../src/editor/locale.ts';
import { checkMessages } from '../src/editor/messages.en-US.ts';
import { dialog, workspace } from '../src/workspace/messages.en-US.ts';
import { checkTypes } from '../src/grading/checks.ts';
import { analyze } from '../src/grading/analyze.ts';
import type { Settings } from '../src/grading/document.ts';
import { defaultSettings } from '../src/library/settings.ts';

test('General Translation covers the local catalogs and has no target languages', () => {
  const config = JSON.parse(readFileSync('gt.config.json', 'utf8'));
  assert.equal(config.defaultLocale, locale);
  assert.equal(locale, 'en-US');
  assert.deepEqual(config.locales, []);
  const patterns = config.files.ts.include.map((pattern: string) =>
    pattern.replace('[locale]', locale)
  );
  assert.deepEqual(
    globSync(patterns)
      .map((file) => file.replaceAll('\\', '/'))
      .sort(),
    ['editor', 'legal', 'library', 'remix', 'workspace'].map(
      (feature) => 'src/' + feature + '/messages.en-US.ts'
    )
  );
});

test('interpolated document titles stay literal even when they look like templates', () => {
  const title = '$& {limit} {title} 👋';
  assert.equal(
    formatMessage(workspace.copyTitle, { title }),
    title + ' (copy)'
  );
  assert.ok(
    formatMessage(dialog.deleteTitle, { title }).includes('“' + title + '”')
  );
  assert.equal(
    formatMessage('{amount} – {amount}', { amount: 1234 }),
    '1,234 – 1,234'
  );
});

test('all built-ins have local labels and a disabled check never changes the score', () => {
  const expected = [...defaultPlugins, adverb()].flatMap(({ name }) =>
    name === 'difficulty'
      ? ['difficulty.hard', 'difficulty.veryHard']
      : ['english.' + name]
  );
  assert.deepEqual([...checkTypes].sort(), expected.sort());
  assert.deepEqual([...checkTypes].sort(), Object.keys(checkMessages).sort());
  const snapshot = {
    text: 'We were quickly informed. Generally speaking, they probably ran very slowly.',
    opaque: [],
    runs: [{ start: 0, pos: 1 }],
  };
  const run = (disabled: Settings['disabled']) =>
    analyze({ snapshot, settings: { ...defaultSettings, disabled } });
  const report = run([]);
  assert.ok(report.issues.length > 2);
  assert.deepEqual(
    run(['custom.adverb', 'unknown.passive', 'custom.constructor']),
    report
  );
  for (const type of checkTypes) {
    assert.deepEqual(run([type]), {
      ...report,
      issues: report.issues.filter((i) => i.type !== type),
    });
  }
  assert.deepEqual(run([...checkTypes]), { ...report, issues: [] });
});
