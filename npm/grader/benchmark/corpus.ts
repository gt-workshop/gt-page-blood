import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Label as Issue, IssueType } from '../src/types.ts';

export interface Example {
  id: string;
  locale: 'en-US';
  group: string;
  text: string;
  words?: number;
  letters?: number;
  sentences?: number;
  segments?: string[];
  check?: IssueType[];
  issues?: { type: IssueType; match: string; occurrence?: number }[];
  equivalent?: string;
  harder?: string;
  note?: string;
}

const types: Record<IssueType, true> = {
  hard: true,
  veryHard: true,
  passive: true,
  adverb: true,
  qualifier: true,
  filler: true,
  intensifier: true,
  complex: true,
  negativeOrIndirect: true,
  hiddenAction: true,
  weakVerbUse: true,
};

const counts = ['words', 'letters', 'sentences'] as const;
const checks = [...counts, 'segments', 'check', 'equivalent', 'harder'];
const fields = new Set([
  'id',
  'locale',
  'group',
  'text',
  'issues',
  'note',
  ...checks,
]);
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function validText(value: unknown): value is string {
  return (
    typeof value === 'string' && value.isWellFormed() && !value.includes('\0')
  );
}

function requireField(valid: unknown, name: string): asserts valid {
  if (!valid) throw new Error('Invalid ' + name);
}

export function expectedIssues(row: Example): Issue[] {
  return (row.issues ?? []).map(({ type, match, occurrence = 1 }) => {
    requireField(
      row.check?.includes(type) && validText(match) && match.length,
      'issue label'
    );
    requireField(
      Number.isSafeInteger(occurrence) && occurrence > 0,
      'occurrence'
    );
    let start = -match.length;
    for (let i = 0; i < occurrence; i++) {
      start = row.text.indexOf(match, start + match.length);
      requireField(start >= 0, 'issue substring');
    }
    return { type, start, end: start + match.length };
  });
}

function validate(row: Example) {
  requireField(row && Object.keys(row).every((k) => fields.has(k)), 'fields');
  requireField(validText(row.id) && slug.test(row.id), 'id');
  requireField(validText(row.group) && slug.test(row.group), 'group');
  requireField(
    row.locale === 'en-US' && validText(row.text),
    'language or text'
  );
  requireField(
    checks.some((k) => Object.hasOwn(row, k)),
    'missing expectations'
  );
  if (row.note !== undefined) requireField(validText(row.note), 'note');
  for (const key of counts) {
    const count = row[key];
    if (count !== undefined)
      requireField(Number.isSafeInteger(count) && count >= 0, key);
  }
  for (const alt of [row.equivalent, row.harder]) {
    if (alt !== undefined)
      requireField(validText(alt) && alt !== row.text, 'alternative');
  }
  if (row.segments !== undefined) {
    requireField(Array.isArray(row.segments), 'segments');
    requireField(
      row.sentences === undefined || row.sentences === row.segments.length,
      'sentence count'
    );
    let cursor = 0;
    for (const segment of row.segments) {
      requireField(validText(segment) && segment.trim().length, 'segment');
      const pos = row.text.indexOf(segment, cursor);
      requireField(
        pos >= cursor && !/[\p{L}\p{Nd}]/u.test(row.text.slice(cursor, pos)),
        'segment coverage'
      );
      cursor = pos + segment.length;
    }
    requireField(
      !/[\p{L}\p{Nd}]/u.test(row.text.slice(cursor)),
      'segment tail'
    );
  }
  if (row.check !== undefined || row.issues !== undefined) {
    requireField(
      Array.isArray(row.check) &&
        row.check.length > 0 &&
        Array.isArray(row.issues),
      'issue checks'
    );
    requireField(
      row.check.every(
        (type) => typeof type === 'string' && Object.hasOwn(types, type)
      ) && new Set(row.check).size === row.check.length,
      'issue types'
    );
    for (const issue of row.issues) {
      requireField(
        issue &&
          Object.keys(issue).every((k) =>
            ['type', 'match', 'occurrence'].includes(k)
          ),
        'issue fields'
      );
    }
    const positions = expectedIssues(row).map((item) => JSON.stringify(item));
    requireField(
      new Set(positions).size === positions.length,
      'duplicate issue'
    );
  }
}

export function parseCorpus(data: string): Example[] {
  const ids = new Set<string>();
  const texts = new Set<string>();
  return data
    .trimEnd()
    .split(/\r?\n/u)
    .map((line, i) => {
      try {
        const row: Example = JSON.parse(line);
        validate(row);
        requireField(
          !ids.has(row.id) && !texts.has(row.text.normalize()),
          'duplicate ID or text'
        );
        ids.add(row.id);
        texts.add(row.text.normalize());
        return row;
      } catch (cause) {
        throw new Error('Bad corpus line ' + (i + 1), { cause });
      }
    });
}

export function digest(source: string | Uint8Array) {
  return createHash('sha256').update(source).digest('hex');
}

export function loadDev() {
  const dir = 'evals/dev';
  const files = readdirSync(dir)
    .filter((name) => name.endsWith('.jsonl'))
    .sort();
  const data = files
    .map((name) =>
      new TextDecoder('utf-8', { fatal: true })
        .decode(readFileSync(join(dir, name)))
        .trimEnd()
    )
    .join('\n');
  return { rows: parseCorpus(data), hash: digest(data) };
}

export function requireDisjoint(dev: Example[], unseen: Example[]) {
  const variants = (row: Example) =>
    [row.text, row.equivalent, row.harder]
      .filter((s): s is string => s !== undefined)
      .map((s) => s.normalize());
  const ids = new Set(dev.map((row) => row.id));
  const texts = new Set(dev.flatMap(variants));
  if (
    unseen.some(
      (row) => ids.has(row.id) || variants(row).some((s) => texts.has(s))
    )
  ) {
    throw new Error('Qualification data overlaps development data');
  }
}
