/** Uses GT Page in the packaged app as a person would, except that nobody sees it. */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { homeFor, start, until } from './door.ts';
import { pageOf } from './page.ts';

const WELCOME = 'Welcome to GT Page · GT Page document';

test('somebody makes a document, imports another and finds both again', async (t) => {
  const folder = homeFor(t);
  const app = start(t, folder);
  const page = pageOf(folder);
  await page.find('Button', WELCOME);
  await app.tell('choose New Document');
  await page.find('Button', 'Untitled · GT Page document');

  // The system's panel opens what the test has listed for it.
  const notes = join(folder, 'notes.md');
  writeFileSync(notes, '# Imported by the File menu\n\nIt has a text.');
  writeFileSync(join(folder, 'pick'), notes);
  await app.tell('choose Import Document…');
  await page.find('Button', 'notes · MD');
  // Its headings are in the outline, and it has been checked.
  await page.find('Button', 'Imported by the File menu');
  await page.find('Text', '9 words');
  await page.find('Text', 'Saved');
  assert.equal(await app.quit(), 0);

  const next = start(t, folder);
  await page.find('Button', 'notes · MD');
  await page.find('Button', 'Untitled · GT Page document');
  assert.equal(await next.quit(), 0);
});

test('somebody quits right after the last letter and finds it again', async (t) => {
  const folder = homeFor(t);
  const app = start(t, folder);
  const page = pageOf(folder);
  await page.find('Button', WELCOME);
  await app.tell('choose New Document');
  await page.find('Button', 'Untitled · GT Page document');
  // The app hears both at once, before the window has shown a letter.
  const [, code] = await Promise.all([page.type('Bread'), app.quit()]);
  assert.equal(code, 0);

  const next = start(t, folder);
  await page.find('Button', 'Bread · GT Page document');
  assert.equal(await next.quit(), 0);
});

test('the settings open with the mouse and close with a key', async (t) => {
  const folder = homeFor(t);
  const app = start(t, folder);
  const page = pageOf(folder);
  await page.click('Button', 'Settings');
  await page.find('Dialog', 'Settings');
  await page.press('Escape');
  await page.gone('Dialog', 'Settings');
  assert.ok((await page.find('Button', 'Settings')).hasFocus);
  assert.equal(await app.quit(), 0);
});

test('safe mode has no accounts', async (t) => {
  const folder = homeFor(t);
  const app = start(t, folder);
  const page = pageOf(folder);
  await page.find('Button', 'Connect ChatGPT');
  await app.tell('choose Reload in Safe Mode');
  await page.gone('Button', 'Connect ChatGPT');
  await page.find('Button', WELCOME);
  await app.tell('choose Reload');
  await page.find('Button', WELCOME);
  assert.ok(!(await page.look('Button', 'Connect ChatGPT')));
  await app.tell('choose Reload with Customizations');
  await page.find('Button', 'Connect ChatGPT');
  assert.equal(await app.quit(), 0);
});

test('a link to the website opens in the browser', async (t) => {
  const folder = homeFor(t);
  const app = start(t, folder);
  await pageOf(folder).click('Link', 'Terms of Service');
  const opened = await until('a page was open', async () => {
    const pages: string[] = JSON.parse(await app.tell('opened'));
    return pages.length ? pages : undefined;
  });
  assert.deepEqual(opened, ['https://gt.page/legal/terms']);
  assert.equal(await app.quit(), 0);
});
