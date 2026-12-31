import assert from 'node:assert/strict';
import test from 'node:test';
import { segment, type Sentence, type Word } from '@gt-grader/en/segmenter';

function sentences(...expected: string[]) {
  const text = expected.join(' ');
  const actual: Sentence[] = segment(text);
  assert.deepEqual(
    actual.map(({ start, end }) => text.slice(start, end)),
    expected
  );
}

function tokens(text: string) {
  const words: Word[] = segment(text).flatMap((s) => s.words);
  return words.map(({ start, end }) => text.slice(start, end));
}

test('speech tags stay with dialogue while independent actions start a sentence', () => {
  for (const speaker of ['Mary', 'I', 'Dr. Ana M. Scott', 'Ana de la Cruz']) {
    sentences(`“Who’s there?” ${speaker} asked.`, 'Nobody answered.');
    sentences('“Who’s there?”', `${speaker} knocked on the door.`);
  }
  sentences('“Who’s there?” Mary asks.', '“Where did you go?” Ruth inquired.');
  sentences('“It’s over.”', 'I called a cab.');
  sentences('“It’s over!”', 'I called a cab.');
  sentences('“It’s over!” I called out.');
  sentences('I asked, “Are you sure?”', 'Maya replied, “Absolutely.”');
});

test('hesitation and interrupted speech', () => {
  sentences('“I… I don’t know,” she said.');
  sentences('“I was only trying to—”', 'She stopped herself.');
  sentences('“Well . . . Maya might know,” I said.', 'She nodded.');
  sentences('Wait...', 'Did you hear that?');
});

test('dotted names and paths keep the surrounding sentence and word offsets', () => {
  sentences(
    'Use Node.js or Next.js to load gt.config.json and .env.local.',
    'Write src/_gt/[locale].json or ./messages/en.json.',
    'Check ../data/archive.xml.',
    'Read Intl.DateTimeFormat and the APP.CONFIG_KEY property.',
    'Save the file.',
    '.NET can load it now.'
  );
  sentences('Set the key.', '.env.local stays on this machine.');
  sentences(
    'Edit config.* and files.<type>.include or ../src/**/*.{ts,js}.',
    'Look in ./.config and dictionary.[js|ts] for ${id}.${index}.',
    'Run the next step.'
  );
  assert.deepEqual(tokens('Write a.bak file in config.settings.json.'), [
    'Write',
    'a',
    'bak',
    'file',
    'in',
    'config',
    'settings',
    'json',
  ]);
  const text = 'Keep this.This is new.  Now wait... Then go.';
  assert.deepEqual(
    segment(text).map((s) => text.slice(s.start, s.end)),
    ['Keep this.', 'This is new.', 'Now wait...', 'Then go.']
  );
});

test('a linked question title can occur in the middle of an instruction', () => {
  sentences(
    '(See How do I restore my data? for more details.)',
    'Read Should I update? to compare versions.',
    'Which version should I use? explains the options.',
    'Did you read the instructions?',
    'Then start the test.'
  );
  sentences('Who is coming?', 'iPhone users should register today.');
});

test('detached literal punctuation and operators stay with their descriptions', () => {
  sentences(
    'Patterns starting with ! exclude matching workspaces.',
    'Characters (trailing ., !, and ? are stripped) can change.',
    'Use count === 1 ? "item" : "items" for this test.',
    'Compare the values (!Object.is(a, b)) before saving.',
    'The type is T extends string ? A : B.',
    'Are you ready ?',
    'Go now!'
  );
});

test('selectors and lowercase names can start sentences after a period', () => {
  sentences(
    'Use the attribute.',
    ':dir() also handles inherited direction.',
    '::before creates a pseudo-element.',
    'Specify the region it is used in.',
    'en-US represents US English.',
    'Cut a strip 12 in. long.'
  );
});

test('a directory argument or comment prefix is not a sentence ending', () => {
  sentences(
    'Run npx eslint . --fix to update the files.',
    'Use . when you mean the current directory.',
    'In gettext, #. comments carry notes and #: lines name files.',
    'These files contain extracted comments (#.) for translators.',
    'The literal symbol is #.',
    'Next, read the notes.',
    'Start with # through ######.',
    'Now continue.'
  );
});

test('optional parameters stay with a description across a dash', () => {
  sentences(
    'translateMany(sources, options, timeout?) — translates all entries.',
    'lookup(key, fallback?) – finds the value.',
    'Call lookup(key, fallback?).',
    '(Ready?)',
    'Begin now.'
  );
});

test('operators and query parameters stay in the sentence', () => {
  sentences(
    'Use options?.theme ?? fallback when user != null.',
    'Append ?lang=en to the URL.',
    'Return { data, code? } from handler?.() on failure.',
    'Use msg`Hello!` to translate the greeting.',
    'Are you ready?',
    'Yes!'
  );
});

test('inner punctuation and punctuation after a closing bracket', () => {
  sentences(
    'The cabin was warm (too warm!) for us.',
    'My uncle (remember him?) is coming to dinner.'
  );
  sentences('It fit (just!).', 'Is it big enough (12 ft.)?', 'Yes.');
  sentences('We paused.', '(What a day!)', 'Then we left.');
  sentences('The drummer—was it Kai?—missed a beat.');
});

test('capital letters can be part of an expression or start a new sentence', () => {
  sentences(
    'The tour begins at 9 a.m. New York time.',
    'MEET AT 5 P.M. IN THE LOBBY.'
  );
  sentences('At 8 p.m. Tessa arrived.', 'We left at 9 p.m.', 'Sam stayed.');
  sentences('I got an A.', 'Mom was thrilled.');
  sentences('We toured the U.S.', 'Canada was next.', 'The U.S. Navy arrived.');
  sentences(
    'We saw Oklahoma! last night.',
    'I saw Panic! at the Disco in Denver.'
  );
});

test('compound joiners and number glyphs preserve the complete source word', () => {
  assert.deepEqual(tokens('She carved a jack-o’-lantern.'), [
    'She',
    'carved',
    'a',
    'jack-o’-lantern',
  ]);
  assert.deepEqual(tokens('Add ½ cup of milk.'), [
    'Add',
    '½',
    'cup',
    'of',
    'milk',
  ]);
  assert.deepEqual(tokens('I saw P!nk in concert.'), [
    'I',
    'saw',
    'P!nk',
    'in',
    'concert',
  ]);
  assert.deepEqual(tokens('Ⅳ ⅜ ¹⁄₈ 1/8 2½-mile 3⁄4-inch rock-’n’-roll'), [
    'Ⅳ',
    '⅜',
    '¹⁄₈',
    '1/8',
    '2½-mile',
    '3⁄4-inch',
    'rock-’n’-roll',
  ]);
});

test('matching forms do not change offsets across layout hints, accents and emoji', () => {
  const text =
    '🪪\r\n   Jose\u0301’s docu\u00adment and T-\u2060shirt.\u2028  P!nk.';
  const [a, b] = segment(text);
  assert.deepEqual(
    a.words.map((w) => w.form),
    ["josé's", 'document', 'and', 't-shirt']
  );
  assert.equal(
    text.slice(a.start, a.end),
    'Jose\u0301’s docu\u00adment and T-\u2060shirt.'
  );
  assert.equal(text.slice(b.words[0].start, b.words[0].end), 'P!nk');
  assert.equal(b.words[0].form, 'p!nk');
});

test('names and initials differ from labels and place abbreviations', () => {
  sentences('Wes and J. Reed walked home together.');
  sentences('We compared plans A and B.', 'Reed liked both.');
  sentences('We visited the U.S. Senate offices in March.');
  sentences('I left Washington, D.C.', 'John stayed there.');
  sentences('I sent Mary St. James flowers.');
  sentences('I crossed Mary St.', 'James bought flowers.');
  sentences('A gym opened at Jack Reed Jr. School in Denver.');
  sentences('I thanked Jack Reed Jr.', 'School started early that day.');
  sentences('Do you need a DVD?', 'eBay sells used copies.');
  sentences('The show ended at 9 p.m.', 'This time we stayed.');
});

test('an embedded aside can end before a proper name', () => {
  sentences('At noon (finally!) Marie arrived.', 'She left.');
  sentences('On Tuesday—can you believe it?—Sam won again.');
  sentences('They left.', '(Was it noon?)', 'Marie stayed.');
  sentences('Oklahoma! opened last night.', 'We saw it.');
});

test('a speaker can be a relative and a speech verb can describe another action', () => {
  sentences('“Who’s there?” Jo’s mother asks.');
  sentences('“Who’s there?”', 'Jo’s mother opens the door.');
  sentences('I shouted, “Stop!”', 'Rita repeated the experiment anyway.');
  sentences('“Stop!” Rita repeated.', 'I put the beaker down.');
});

test('numeric spans and normalized forms are independent of later links', () => {
  for (const token of [
    '４E+３',
    '2e+7',
    '7.3E−5',
    '10⁻³',
    '3⁄4',
    '¹⁄₈',
    'v2.1.3',
    'M!RA',
    'T-\u2060shirt',
  ]) {
    const text = 'Check ' + token + ' here.';
    const [plain] = segment(text);
    assert.deepEqual(plain, segment(text + ' See https://example.org.')[0]);
    assert.deepEqual(tokens(text), ['Check', token, 'here']);
  }
  sentences('We won.¹', 'The crowd cheered.');
  assert.deepEqual(tokens('We won.¹ The crowd cheered.'), [
    'We',
    'won',
    'The',
    'crowd',
    'cheered',
  ]);
});

test('URL and email punctuation stays inside the right range', () => {
  for (const token of [
    'orders!rush@example.org',
    'sales&support@example.org',
    "https://example.org/wiki/O'Brien",
    'example.org:8443/status',
    'https://example.org/2022–2023/results',
    'https://example.org/wiki/Sea_(film)',
  ]) {
    assert.deepEqual(tokens('See (' + token + ')—then go.'), [
      'See',
      token,
      'then',
      'go',
    ]);
    assert.deepEqual(tokens('Visit <' + token + '>.'), ['Visit', token]);
  }
});

test('symbols and measurements can finish a sentence while initials and titles continue', () => {
  sentences(
    'Put the result in x.',
    'Repeat the same operation for y.',
    'Wait 100 ms.',
    'Retry requests that fail.',
    'Set the language to fr.',
    'Visit /fr.',
    'Check the example in B.',
    'Add its link here.',
    'No.',
    'en-GB uses a different spelling.'
  );
  sentences(
    'In 2020 Ms. Jones met Fr. Brown.',
    'Ask J. Read about invoice No. 42.',
    'Wait 100 ms before retrying.'
  );
});

test('inline syntax and optional route parameters keep their punctuation', () => {
  sentences(
    'Show an image with ![Example](/assets/sample.png).',
    'Use type List = [First, ...Rest] for a nonempty list.',
    'The pattern ^/(?!admin/).* excludes a directory.',
    'An optional :id? parameter can appear in a route.',
    'Wrap the example in <p>Welcome!</p> and render it.',
    'Do you need an ID?',
    'Yes.'
  );
});

test('closing delimiters after a placeholder stay with the preceding sentence', () => {
  sentences(
    'Return { "rows": [...], "cursor": ... }.',
    'Call setup({ ... }).',
    'Render <Label value={compute(...)}>.',
    'Wrap the type in Partial<...>.',
    'Check <Label value="…">.',
    'Wait...',
    'Do you see it?'
  );
});

test('a punctuated example can be embedded in a longer clause', () => {
  sentences(
    'Use links (images, text, etc.) in your message.',
    'Choose {n, plural, one {One car.} other {Many cars.}} for a count.',
    'The greeting Hello, {user}! with a name is common.',
    'Using I prefer {warm ? "tea" : "coffee"}. splits the sentence.',
    'Splitting Enter your name. into three tokens loses context.',
    'Follow How do I install it? or the setup guide.',
    'Copy ${user}.',
    'my-lib supplies a default.'
  );
  sentences('We offered snacks (chips, fruit, etc.).', 'Everyone took some.');
});
