import assert from 'node:assert/strict';
import test from 'node:test';
import { findings } from './findings.ts';

test('still is not an adverb issue but can sit inside a passive', () => {
  const text =
    'We still have time. It still works quickly. The file is still being reviewed.';
  assert.deepEqual(findings(text, 'english.adverb'), ['quickly']);
  assert.deepEqual(findings(text, 'english.passive'), [
    'is still being reviewed',
  ]);
});

test('get started is passive only when an agent is named', () => {
  for (const text of [
    'Get started',
    'To get started, run the command.',
    'How to get started',
    'Ready to get started?',
    "Let's get started.",
    'Teams can get started in minutes.',
    'Here is how developers get started.',
    'The project got started in 2020.',
    'To get started by installing the package, open a terminal.',
  ])
    assert.deepEqual(findings(text, 'english.passive'), [], text);
  assert.deepEqual(
    findings(
      'Engines get started by a timer. The engine was started. Jobs get queued.',
      'english.passive'
    ),
    ['get started', 'was started', 'get queued']
  );
});

test('fail to is indirect only when negated', () => {
  assert.deepEqual(
    findings(
      'The build fails to compile. The request failed to load. ' +
        'Retry jobs that fail to start. The server is failing to respond. ' +
        'Flag systems unable to connect.',
      'english.negativeOrIndirect'
    ),
    []
  );
  assert.deepEqual(
    findings(
      'It never fails to impress. Do not fail to reply. Don’t fail to reply. ' +
        'You must not fail to sign.',
      'english.negativeOrIndirect'
    ),
    ['never fails to', 'Do not fail to', 'Don’t fail to', 'not fail to']
  );
});

test('adverbs of time, frequency and extent are not issues', () => {
  assert.deepEqual(
    findings(
      'The file already exists. We often travel. Sometimes it rains. ' +
        'Finally, save the file. Alternatively, print it. It usually works. ' +
        'The newly added row is exactly ten pixels tall. Recently, it moved slowly.',
      'english.adverb'
    ),
    ['slowly']
  );
  assert.deepEqual(
    findings(
      'The anomaly is real. The music is otherworldly. Load the WebAssembly file. ' +
        'The webassembly build runs.',
      'english.adverb'
    ),
    []
  );
  assert.deepEqual(
    findings('The file was already deleted.', 'english.passive'),
    ['was already deleted']
  );
});

test('states and purposes differ from passive actions', () => {
  assert.deepEqual(
    findings(
      'The price is based on usage. The card is intended for travel. ' +
        'This is meant to last. The tool is designed to help. Staff are expected to reply. ' +
        'This is expected. The office is located in Ohio. The day is not yet known. ' +
        'No key is needed. The plan is flawed. The band is underrated. ' +
        'The route is unauthenticated by design. All we did was run the tests.',
      'english.passive'
    ),
    []
  );
  assert.deepEqual(
    findings(
      'The app was designed by Ana. The result was expected by the team. ' +
        'The bridge was designed in May. What she did was reported. ' +
        'The setting is enabled by default. The file is needed by the build. ' +
        'The file could not be located.',
      'english.passive'
    ),
    [
      'was designed',
      'was expected',
      'was designed',
      'was reported',
      'is enabled',
      'is needed',
      'could not be located',
    ]
  );
});

test('purchase is complex as a verb but not as a noun', () => {
  assert.deepEqual(
    findings(
      'The purchase needs approval. Ask for purchase approval. ' +
        'All purchases need a receipt. Check each purchase that is late. Wait before purchase.',
      'english.complex'
    ),
    []
  );
  assert.deepEqual(
    findings(
      'Purchase a ticket. You can purchase more. We plan to purchase seats. She purchased it.',
      'english.complex'
    ),
    ['Purchase', 'purchase', 'purchase', 'purchased']
  );
});

test('contrasts, limits and literal thoughts are plain wording', () => {
  assert.deepEqual(
    findings(
      'Add the required keys, not unexpected keys. These find broken links, not wrong answers.',
      'english.negativeOrIndirect'
    ),
    []
  );
  assert.deepEqual(
    findings('It is not wrong. Not unusual.', 'english.negativeOrIndirect'),
    ['not wrong', 'Not unusual']
  );
  assert.deepEqual(
    findings(
      "They don't just want docs. I just want to help. " +
        'The braces are displayed literally rather than evaluated.',
      'english.filler'
    ),
    ['just']
  );
  assert.deepEqual(
    findings(
      'Now it knows how I think. I think it works.',
      'english.qualifier'
    ),
    ['I think']
  );
});
