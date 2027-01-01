/**
 * What a Mac does with text for every app, in the packaged one. Nobody hears or sees any of it, or finds it in their settings: an
 * automatic run only takes notes of that.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { homeFor, start, until } from './door.ts';
import { pageOf } from './page.ts';

const skip = process.platform !== 'darwin';

test(
  'the Edit menu reads aloud and turns on what the system puts in',
  { skip },
  async (t) => {
    const folder = homeFor(t);
    const app = start(t, folder);
    const page = pageOf(folder);
    const noted = async () => JSON.parse(await app.tell('noted')) as string[];

    await app.tell('choose New Document');
    await page.find('Button', 'Untitled · GT Page document');
    await page.type('Two words');
    await page.find('Button', 'Two words · GT Page document');
    await app.tell('choose Start Speaking');
    const [everything = ''] = await noted();
    assert.match(everything, /^speak [^]*\nTwo words(\n|$)/);

    for (const name of [
      'Select All',
      'Start Speaking',
      'Show Substitutions',
      'Smart Quotes',
      'Smart Dashes',
      'Text Replacement',
    ])
      assert.equal(await app.tell(`choose ${name}`), 'true', name);
    assert.deepEqual(await noted(), [
      'speak Two words',
      'substitutions',
      'flip Habit.Quotes',
      'flip Habit.Dashes',
      'flip Habit.Shortcuts',
    ]);
    assert.equal(await app.quit(), 0);
  }
);

test(
  'the system’s quotes take the place of typed ones once somebody wants that',
  { skip },
  async (t) => {
    const folder = homeFor(t);
    // What the menu would write into the app’s settings, for this run alone.
    const app = start(t, folder, undefined, {}, [
      '-WebAutomaticQuoteSubstitutionEnabled',
      '1',
    ]);
    const page = pageOf(folder);
    const rest = ' · GT Page document';
    const titled = (title: RegExp) =>
      until(`there was a document with the title ${title}`, async () =>
        (await page.things()).find(
          ({ role, name }) =>
            role === 'Button' &&
            name.endsWith(rest) &&
            title.test(name.slice(0, -rest.length))
        )
      );

    await app.tell('choose New Document');
    await titled(/^Untitled$/);
    // Which quotes these are depends on the language. The system looks at each of them when it is typed.
    await page.type('"');
    await titled(/^[^"]$/);
    await page.type('Hi');
    await page.type('"');
    await titled(/^[^"]Hi[^"]$/);
    assert.equal(await app.quit(), 0);
  }
);
