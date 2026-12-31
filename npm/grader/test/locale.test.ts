import assert from 'node:assert/strict';
import test from 'node:test';
import { Grader as CoreGrader } from '@gt-grader/core';
import { enUS } from '@gt-grader/en-us';
import { grade, Grader, type LocaleResolution } from 'gt-grader';
import { defaultPlugins, sentenceDifficulty } from 'gt-grader/plugins';

// Languages without a configuration need a formula from the caller.
const scoring = {
  sentence: ({ words }: { words: readonly unknown[] }) =>
    Math.min(18, words.length),
};

test('en and en-US select the bundled configuration in any letter case', () => {
  const text = 'Dr. Roy arrived early. It was quickly reviewed.';
  const expected = new Grader().grade(text);
  assert.ok(expected.issues.some(({ type }) => type === 'english.passive'));
  const probe = {
    name: 'probe',
    mode: 'sync' as const,
    scope: 'document' as const,
    run({ locale }: { locale: string }) {
      assert.equal(locale, 'en-US');
      return [];
    },
  };
  for (const locale of ['en-US', 'EN-us', 'en', 'EN']) {
    assert.deepEqual(new Grader({ locale }).grade(text), expected);
    const plugins = [...defaultPlugins, probe];
    assert.deepEqual(new Grader({ locale, plugins }).grade(text), expected);
  }
});

test('unconfigured locales are rejected unless the caller supplies scoring', () => {
  for (const locale of ['en-GB', 'fr', 'und']) {
    assert.throws(() => new Grader({ locale }), {
      name: 'RangeError',
      message: new RegExp(
        `No sentence scoring is configured for “${locale}”.*supply scoring\\.sentence`
      ),
    });
    const { score, issues } = new Grader({ locale, scoring }).grade(
      'It was quickly reviewed.'
    );
    assert.equal(score, 4);
    assert.deepEqual(issues, []);
  }
});

test('language selection is visible even before grading and independent of overrides', () => {
  const defaults: LocaleResolution = {
    requested: null,
    locale: 'en-US',
    language: 'en-US',
  };
  assert.deepEqual(new Grader().localeResolution, defaults);
  const native = new Grader({
    locale: 'EN-us',
    segmenter: 'intl',
    plugins: [],
  });
  assert.deepEqual(native.localeResolution, {
    ...defaults,
    requested: 'EN-us',
  });
  assert.ok(Object.isFrozen(native.localeResolution));
  assert.deepEqual(new CoreGrader({ scoring }).localeResolution, {
    requested: null,
    locale: 'und',
    language: null,
  });
  // Only the bundle treats plain English as US English.
  for (const locale of ['en', 'EN']) {
    assert.deepEqual(new Grader({ locale }).localeResolution, {
      ...defaults,
      requested: locale,
    });
    const core = { locale, languages: [enUS] };
    assert.throws(() => new CoreGrader(core), /No sentence scoring/);
    assert.equal(
      new CoreGrader({ ...core, scoring }).localeResolution.language,
      null
    );
  }
  for (const locale of ['en-GB', 'en-US-u-nu-latn', 'qaa']) {
    const unmatched = {
      requested: locale,
      locale,
      language: null,
    };
    assert.deepEqual(
      new Grader({ locale, scoring }).localeResolution,
      unmatched
    );
    assert.deepEqual(
      new CoreGrader({ locale, languages: [enUS], scoring }).localeResolution,
      unmatched
    );
  }
});

test('explicit aliases select the configured grader for callbacks and sessions', async () => {
  const text = 'The file was quickly deleted by the editor.';
  const options = {
    locale: 'EN-gb',
    localeAliases: { 'en-GB': 'en-us' },
  };
  const bundle = new Grader(options);
  const core = new CoreGrader({ ...options, languages: [enUS] });
  options.localeAliases['en-GB'] = 'fr';
  for (const grader of [bundle, core]) {
    assert.deepEqual(grader.localeResolution, {
      requested: 'EN-gb',
      locale: 'en-US',
      language: 'en-US',
    });
    assert.deepEqual(grader.grade(text), grade(text));
    assert.deepEqual(await grader.gradeAsync(text), grade(text));
    const session = grader.createSession();
    assert.deepEqual(session.update(text).result, grade(text));
    session.dispose();
  }
  const grader = new CoreGrader({
    languages: [{ locale: 'fr' }, { locale: 'qaa-XX' }],
    locale: 'qaa',
    localeAliases: { QAA: 'QAA-xx' },
    segmenter(text, locale) {
      assert.equal(locale, 'qaa-XX');
      return enUS.segmenter(text);
    },
    scoring: {
      ...scoring,
      document({ locale }) {
        assert.equal(locale, 'qaa-XX');
        return 3;
      },
    },
  });
  assert.equal(grader.grade(text).score, 3);
  // An explicit alias for plain English agrees with the built-in one.
  const plain = { locale: 'en', localeAliases: { en: 'en-US' } };
  assert.deepEqual(
    new Grader(plain).localeResolution,
    new Grader({ locale: 'en' }).localeResolution
  );
});

test('aliases cannot override configurations, chain or point to missing languages', () => {
  const invalid: Record<string, string>[] = [
    { 'EN-us': 'en-US' },
    { en: 'en-US', EN: 'en-US' },
    { en: 'en-GB', 'en-GB': 'en-US' },
    { en: 'en_US' },
    { en_US: 'en-US' },
    { en: 'fr' },
  ];
  for (const localeAliases of invalid) {
    assert.throws(() => new Grader({ localeAliases }), RangeError);
  }
  // @ts-expect-error Validate JavaScript callers as well.
  assert.throws(() => new Grader({ localeAliases: null }), TypeError);
});

test('other languages use native sentence and word boundaries', () => {
  const japanese = new Grader({ locale: 'ja', scoring }).grade(
    '日本です。明日は雨です！'
  );
  assert.equal(japanese.counts.sentences, 2);
  assert.ok(japanese.counts.words > japanese.counts.sentences);

  const arabic = new Grader({ locale: 'ar-EG', scoring }).grade(
    'أين أنت؟ هنا ٤٢ كلمة.'
  );
  assert.equal(arabic.counts.sentences, 2);
  assert.equal(arabic.counts.words, 5);
});

test('line boundaries, normalization and emoji filtering survive locale changes', () => {
  const grader = new Grader({ locale: 'fr', scoring });
  const text = '  Café  \r\n  déjà vu\u2028🙂\n   42  ';
  const result = grader.grade(text);
  assert.equal(result.counts.sentences, 3);
  assert.equal(result.counts.words, 4);
  assert.equal(result.counts.letters, 10);
  assert.deepEqual(grader.grade(text.normalize('NFD')), result);
  assert.equal(grader.grade('1️⃣ 👩‍🔬 …').score, 0);
  assert.equal(grader.grade('2️⃣42').counts.words, 1);
});

test('an unsupported ICU locale can still process text without English style rules', () => {
  const text = 'The book was quickly read.';
  for (const locale of ['es-MX', 'qaa']) {
    const grader = new Grader({ locale, scoring });
    const result = grader.grade(text);
    assert.equal(result.counts.words, 5);
    assert.deepEqual(result.issues, []);
    assert.deepEqual(grader.grade(text), result);
  }
});

test('difficulty findings keep original UTF-16 offsets across lines and accents', () => {
  const sentence = 'Tre\u0300s ' + 'loin '.repeat(92) + 'ici !';
  const prefix = '🙂 Bonjour.\r\n  ';
  const text = prefix + sentence + '  \u2028 Encore.';
  const { issues } = new Grader({
    locale: 'fr-FR',
    scoring,
    plugins: [sentenceDifficulty()],
  }).grade(text);
  assert.deepEqual(issues, [
    {
      type: 'difficulty.veryHard',
      range: { start: prefix.length, end: prefix.length + sentence.length },
    },
  ]);
});
