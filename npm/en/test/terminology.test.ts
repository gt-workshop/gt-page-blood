import assert from 'node:assert/strict';
import test from 'node:test';
import { segment } from '@gt-grader/en/segmenter';
import { createSpecialistTerms } from '../dist/terminology.js';

const specialistTerms = createSpecialistTerms();

function checkTerms(text: string, expected: string[]) {
  const actual = segment(text).flatMap(({ words }) => {
    const hits = specialistTerms(text, words);
    return words.filter((_, i) => hits[i]).map((word) => word.form);
  });
  assert.deepEqual(actual, expected, text);
}

test('ordinary words ending in -es do not inherit shorter legal terms', () => {
  checkTerms('She writes.', []);
  checkTerms('The clerk WRITES.', []);
  checkTerms('The clerk writes two writs.', ['writs']);
  checkTerms('The judge issued a writ.', ['writ']);
  checkTerms('The court issued two writs.', ['writs']);
  checkTerms('The judge writes about the writ’s effect.', ["writ's"]);
  checkTerms('They discuss torts over chocolate tortes.', ['torts']);
  checkTerms(
    'The CLI writes the results to your files so you can review them alongside your code in Git.',
    []
  );
});

test('specialist plurals and topic cues survive inflection', () => {
  checkTerms('The team uses two regexes.', ['regexes']);
  checkTerms('They replaced both gearboxes.', ['gearboxes']);
  checkTerms('The designer shared two swatches.', ['swatches']);
  checkTerms('They built two trusses.', ['trusses']);
  checkTerms('They performed two biopsies.', ['biopsies']);
  checkTerms('The table shows two indexes.', ['indexes']);
  checkTerms('The two species share a niche.', ['niche']);
});

test('TypeScript is distinct from a publishing typescript', () => {
  checkTerms('Use TypeScript to write tests.', []);
  checkTerms('We write code in typescript.', []);
  checkTerms('The editor supports the typescript plugin.', []);
  checkTerms('The editor uses TypeScript.', []);
  checkTerms('💡 The author uses TypeScript’s editor.', []);
  checkTerms('The editor uses Type\u00adScript.', []);
  checkTerms('The editor reviewed two typescripts.', ['typescripts']);
  checkTerms('The author checked the typescript in TypeScript.', [
    'typescript',
  ]);
});

test('lowercase typescript names the language unless it is countable', () => {
  checkTerms('The editor lets you write typescript here.', []);
  checkTerms('Typescript works well in the editor.', []);
  checkTerms('The author wrote a book on typescript.', []);
  checkTerms('This uses typescript in the editor.', []);
  checkTerms('Open the typescript file in your editor.', []);
  checkTerms('The editor lost the typescript.', ['typescript']);
  checkTerms('The editor read her final typescript.', ['typescript']);
  checkTerms("The editor kept the author's typescript.", ['typescript']);
  checkTerms('The editor checked this revised typescript.', ['typescript']);
  checkTerms('The author signed that final typescript.', ['typescript']);
  checkTerms('The author likes that this needs typescript.', []);
  checkTerms('The editor knows that can use typescript.', []);
});

test('the phrase around ICU separates software resources from a hospital unit', () => {
  checkTerms('The dates come from the ICU data files.', []);
  checkTerms('Read about dates in the ICU docs.', []);
  checkTerms('We copied the rules from the ICU project.', []);
  checkTerms('Our app uses ICU plural rules.', []);
  checkTerms('The hospital app uses ICU plural rules.', []);
  checkTerms('The dates are wrong in ICU.', []);
  checkTerms('The ICU tokenizer splits words.', []);
  checkTerms('The nurse checked the ICU data.', ['icu']);
  checkTerms('The ICU was full last night.', ['icu']);
  checkTerms('She works in an ICU.', ['icu']);
  checkTerms('Two ICU beds were open.', ['icu']);
  checkTerms('My dad left the ICU last week.', ['icu']);
  checkTerms('The ICU’s staff helped us all.', ["icu's"]);
  checkTerms('The ICU’s plural rules help us all.', []);
  checkTerms('In the ICU, data comes from each bed.', ['icu']);
});

test('ICU needs a clinical cue outside of software names', () => {
  checkTerms('ICU MessageFormat', []);
  checkTerms('We use ICU to format code.', []);
  checkTerms('The hospital app uses ICU MessageFormat.', []);
  checkTerms('The nurse tests ICU message format.', []);
  checkTerms('The hospital uses the ICU library.', []);
  checkTerms('The hospital software uses ICU for dates.', []);
  checkTerms('Use a parser from the ICU library.', []);
  checkTerms('They took her to the ICU.', ['icu']);
  checkTerms('She spent a night in the ICU.', ['icu']);
  checkTerms('She was admitted to the ICU.', ['icu']);
  checkTerms('The ICU nurse helped.', ['icu']);
  checkTerms('The patient is in the ICU.', ['icu']);
  checkTerms('He admitted his shock.', []);
});
