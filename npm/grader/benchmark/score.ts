import { isDeepStrictEqual } from 'node:util';
import type { ReadabilityResult, RuleType } from '../src/types.ts';
import { expectedIssues, type Example } from './corpus.ts';

// Labels can also cover checks that are off by default.
type CheckType = Finding['type'] | `english.${RuleType}`;
type Report = Omit<ReadabilityResult, 'issues'> & {
  issues: { type: CheckType; range: Finding['range'] }[];
};
type Analyze = (text: string) => Report;
type Split = (text: string) => string[];
type Failure = { check: string; expected: unknown; actual: unknown };

type Finding = ReadabilityResult['issues'][number];
type Order = 'correct' | 'tied' | 'reversed';

function position({ type, range }: Report['issues'][number]) {
  return [type, range.start, range.end].join('/');
}

function matchCounts(expected: Report['issues'], actual: Report['issues']) {
  // Consume each label once. A partial overlap still counts as a miss.
  const missing = new Map(expected.map((issue) => [position(issue), issue]));
  const extra = actual.filter((issue) => !missing.delete(position(issue)));
  const missed = [...missing.values()];
  const partial = extra.filter(({ type, range }) =>
    missed.some(
      (label) =>
        type === label.type &&
        range.start < label.range.end &&
        label.range.start < range.end
    )
  );
  return {
    exact: expected.length - missing.size,
    falsePositives: extra.length,
    falseNegatives: missing.size,
    partial: partial.length,
  };
}

function metrics({ counts: { letters, words, sentences }, score }: Report) {
  return { letters, words, sentences, score };
}

export function evaluate(row: Example, analyze: Analyze, split: Split) {
  const failures: Failure[] = [];
  const check = (check: string, expected: unknown, actual: unknown) => {
    if (!isDeepStrictEqual(expected, actual))
      failures.push({ check, expected, actual });
  };
  const result = analyze(row.text);
  for (const key of ['letters', 'words', 'sentences'] as const) {
    if (row[key] !== undefined) check(key, row[key], result.counts[key]);
  }
  if (row.segments !== undefined)
    check('segments', row.segments, split(row.text));
  const labels = expectedIssues(row);
  const rules = row.check?.map((local) => {
    const type: CheckType =
      local === 'hard' || local === 'veryHard'
        ? `difficulty.${local}`
        : `english.${local}`;
    const expected = labels
      .filter((label) => label.type === local)
      .map(({ start, end }) => ({ type, range: { start, end } }));
    // Select by local name, then compare the full type to catch namespace errors.
    const actual = result.issues.filter((issue) =>
      issue.type.endsWith('.' + local)
    );
    const counts = matchCounts(expected, actual);
    if (counts.falsePositives || counts.falseNegatives)
      check(
        'issues',
        expected.map(position).sort(),
        actual.map(position).sort()
      );
    return { type, ...counts };
  });
  if (row.equivalent !== undefined) {
    check('equivalent', metrics(result), metrics(analyze(row.equivalent)));
  }
  let pair: Order | undefined;
  if (row.harder !== undefined) {
    const rewrite = analyze(row.harder).score;
    pair =
      rewrite > result.score
        ? 'correct'
        : rewrite === result.score
          ? 'tied'
          : 'reversed';
    if (pair !== 'correct') check('harder', '> ' + result.score, rewrite);
  }
  return { id: row.id, group: row.group, failures, rules, pair };
}

export type Outcome = ReturnType<typeof evaluate>;

export function aggregate(results: Outcome[]) {
  const groups = new Map<string, { passed: number; total: number }>();
  const pairs = new Map<string, Record<Order, number>>();
  const rules = new Map<
    string,
    ReturnType<typeof matchCounts> & { checked: number }
  >();
  let passed = 0;
  for (const row of results) {
    const group = groups.get(row.group) ?? { passed: 0, total: 0 };
    group.total++;
    if (row.failures.length === 0) {
      group.passed++;
      passed++;
    }
    groups.set(row.group, group);
    if (row.pair) {
      const counts = pairs.get(row.group) ?? {
        correct: 0,
        tied: 0,
        reversed: 0,
      };
      counts[row.pair]++;
      pairs.set(row.group, counts);
    }
    for (const rule of row.rules ?? []) {
      const counts = rules.get(rule.type) ?? {
        checked: 0,
        exact: 0,
        falsePositives: 0,
        falseNegatives: 0,
        partial: 0,
      };
      counts.checked++;
      counts.exact += rule.exact;
      counts.falsePositives += rule.falsePositives;
      counts.falseNegatives += rule.falseNegatives;
      counts.partial += rule.partial;
      rules.set(rule.type, counts);
    }
  }
  return {
    passed,
    total: results.length,
    groups: Object.fromEntries(groups),
    pairs: Object.fromEntries(pairs),
    rules: Object.fromEntries(
      [...rules].map(([type, counts]) => {
        const predicted = counts.exact + counts.falsePositives;
        const labeled = counts.exact + counts.falseNegatives;
        return [
          type,
          {
            ...counts,
            precision: predicted ? counts.exact / predicted : null,
            recall: labeled ? counts.exact / labeled : null,
          },
        ];
      })
    ),
  };
}
