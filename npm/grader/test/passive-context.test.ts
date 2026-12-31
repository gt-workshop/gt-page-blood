import assert from 'node:assert/strict';
import test from 'node:test';
import { grade } from 'gt-grader';

function passives(text: string) {
  return grade(text)
    .issues.filter(({ type }) => type === 'english.passive')
    .map(({ range }) => text.slice(range.start, range.end));
}

test('irregular and prefixed passives keep the original verb group', () => {
  const text =
    '🔔 Edits are never overwritten. A file may be overwritten. ' +
    'The alias is not re-exported. The book has been re‑written. ' +
    'The parts are being pre-assembled. Errors are rethrown. ' +
    'The edits are not undone. This cannot be undone.';
  assert.deepEqual(passives(text), [
    'are never overwritten',
    'may be overwritten',
    'is not re-exported',
    'has been re‑written',
    'are being pre-assembled',
    'are rethrown',
    'are not undone',
    'cannot be undone',
  ]);
  assert.deepEqual(
    passives(
      'We have overwritten the log. They re-exported the data. We have undone the edits. ' +
        'She is well-read. The tool is hand-held. The feed is text-based.'
    ),
    []
  );
});

test('compound operations can be passive while compound descriptions stay unmarked', () => {
  const text =
    "🔡 Paths are percent-encoded. The value isn't number‑formatted. " +
    'The payload cannot be base64-decoded. Keys are type-checked. ' +
    'The code is MIT-licensed. The string is well-formed. The page is well-formatted.';
  assert.deepEqual(passives(text), [
    'are percent-encoded',
    "isn't number‑formatted",
    'cannot be base64-decoded',
    'are type-checked',
  ]);
});

test('a shared auxiliary can precede an adjective and a passive with an agent', () => {
  assert.deepEqual(
    passives(
      'Both entries are invalid and rejected by validation. ' +
        'The rule is incomplete and ignored by the compiler. ' +
        'Both entries are invalid and incomplete. They were there and walked by the lake.'
    ),
    ['are invalid and rejected', 'is incomplete and ignored']
  );
});

test('inverted subjects and states differ from passive actions', () => {
  assert.deepEqual(
    passives(
      'Local words are fine, as are internationalized domain names. ' +
        'Titles work, as do labels. The app is never stuck. ' +
        'The labels were stuck by hand. Domain names are internationalized by the client.'
    ),
    ['were stuck', 'are internationalized']
  );
});

test('no longer interrupts a passive without introducing one', () => {
  const text =
    '🔔 Strings are no longer accepted by the schema. A key can no longer be used. ' +
    'They no longer accept strings. There are no accepted changes.';
  assert.deepEqual(passives(text), [
    'are no longer accepted',
    'can no longer be used',
  ]);
});

test('a predicate noun can follow a participle in a statement or question', () => {
  const text =
    'A document is structured data. Is paid localization software worth it? ' +
    'The data is structured by the client. The author is paid monthly. ' +
    'Are translated pages indexed by search engines? Is this document translated? ' +
    'Is this what they ordered? Is it true the record was updated?';
  assert.deepEqual(passives(text), [
    'is structured',
    'is paid',
    'Are translated pages indexed',
    'Is this document translated',
    'was updated',
  ]);
});

test('a passive phrase cannot consume part of an identifier', () => {
  assert.deepEqual(
    passives(
      'The type is translated_file. The value is submitted_form. ' +
        'The key status_is updated. The file is translated by the team. ' +
        'The source_file is updated.'
    ),
    ['is translated', 'is updated']
  );
});

test('a participle before a noun can describe a field or an addition', () => {
  assert.deepEqual(
    passives(
      'These are required additions. Those are recommended settings. ' +
        'Both fields are required by law. A signature is required to proceed. ' +
        'Two options are recommended for beginners.'
    ),
    ['are required', 'is required', 'are recommended']
  );
});

test('get can take an object modified by a participle', () => {
  assert.deepEqual(
    passives(
      'Get all configured locales. Fields get recommended lengths. ' +
        'Headings do not get generated IDs. We are getting printed tickets. ' +
        'You can get written permission. Get started with the tutorial.'
    ),
    []
  );
  assert.deepEqual(
    passives(
      'IDs get generated automatically. New fields get configured as needed. ' +
        'Flyers are getting printed. We got sent tickets. They get paid monthly. ' +
        'Users got notified hours later. No jobs get queued unless requested. ' +
        'Files get printed once. Engines get started by a timer.'
    ),
    [
      'get generated',
      'get configured',
      'are getting printed',
      'got sent',
      'get paid',
      'got notified',
      'get queued',
      'get printed',
      'get started',
    ]
  );
});

test('status comparisons and descriptions differ from passive actions', () => {
  const text =
    'The request is malformed or invalid. A cached token is outdated. ' +
    'Show the icon when status is found or pending. Only completed jobs are found. ' +
    'Each job is completed, failed, or unknown. If you are just getting started, read on. ' +
    'These are colored labels. Replies are threaded discussions. They are generated types. ' +
    'No status is found. A record is found in the database. The run is completed by noon. ' +
    'Tags are colored by hand. The data is generated automatically.';
  assert.deepEqual(passives(text), [
    'is found',
    'is found',
    'is completed',
    'are colored',
    'is generated',
  ]);
});

test('passive verbs after modifiers, questions and technical compounds', () => {
  const text =
    '🔔 Keys can then be overridden. Values are neither translated nor sorted. ' +
    'Files were likely moved. The field is most often used at checkout. ' +
    'What are keys, and how are they validated? How are new files delivered in production? ' +
    'Numbers are zero-padded. Unused code is tree-shaken. ' +
    'Data is SHA-256 hashed. Calls are rate limited. ' +
    'How are paid subscriptions different? This is a low rate. We limited calls.';
  assert.deepEqual(passives(text), [
    'can then be overridden',
    'are neither translated',
    'were likely moved',
    'is most often used',
    'are they validated',
    'are new files delivered',
    'are zero-padded',
    'is tree-shaken',
    'is SHA-256 hashed',
    'are rate limited',
  ]);
});

test('a participle can express an action or a state depending on context', () => {
  const text =
    'Files should be committed to the repository. Versions are prepared before release. ' +
    'The signal is mixed with music. This is done with a filter. The terms get confused. ' +
    'I am committed to teaching. We are prepared for the trip. Reactions were mixed. ' +
    'She is done with dinner. Children get confused.';
  assert.deepEqual(passives(text), [
    'should be committed',
    'are prepared',
    'is mixed',
    'is done',
    'get confused',
  ]);
});

test('a second predicate can reuse a linking verb across a list or parenthesis', () => {
  const text =
    'The setting is off by default and remembered for each user. ' +
    'A token is missing or placed inside a block. Contents must be static text or wrapped in tags. ' +
    'The video is a media alternative and clearly labeled as such. ' +
    'It is small, free, and widely used. The key must be a string (for example, "a"), not concatenated with a name. ' +
    'The artist is a writer and walked to town. They practiced, and quickly improved. ' +
    'She was at home, and quietly worked. He was alert, quiet, and slowly opened the door.';
  assert.deepEqual(passives(text), [
    'is off by default and remembered',
    'is missing or placed',
    'must be static text or wrapped',
    'is a media alternative and clearly labeled',
    'widely used',
    'not concatenated',
  ]);
});
