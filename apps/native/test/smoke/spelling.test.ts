/** A wrong word in the packaged app: the line below it, and the system’s menu with its corrections. Only a Mac knows wrong words. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { homeFor, start, until } from './door.ts';
import { pageOf } from './page.ts';

/** A line below a wrong word, in points. */
type Line = { x: number; y: number; w: number; h: number };
/** What the system’s menu had for a word. */
type Offer = { corrections: string[]; x: number; y: number };

test(
  'a wrong word gets a line, and the system’s menu corrects it',
  { skip: process.platform !== 'darwin' },
  async (t) => {
    const folder = homeFor(t);
    const app = start(t, folder);
    const page = pageOf(folder);
    const lines = async () =>
      JSON.parse(await app.tell('underlined')) as Line[];
    const titled = (name: string) =>
      page.find('Button', `${name} · GT Page document`);

    // Whoever makes a document can write its title at once.
    await app.tell('choose New Document');
    await titled('Untitled');
    await page.type('A wrods');
    await titled('A wrods');
    // Nobody looks at a word that somebody is still writing.
    assert.deepEqual(await lines(), []);
    await page.type(' ');
    const [line] = await until('there was a line', async () => {
      const all = await lines();
      return all.length ? all : undefined;
    });

    // The menu opens for the word above the line, at the mouse.
    await app.tell('plan words');
    const [x, y] = [Math.round(line.x + line.w / 2), Math.round(line.y - 8)];
    await app.tell(`menu ${x} ${y}`);
    await titled('A words');
    const offers = JSON.parse(await app.tell('offers')) as Offer[];
    assert.equal(offers.length, 1);
    assert.ok(offers[0].corrections.includes('words'));
    assert.deepEqual([offers[0].x, offers[0].y], [x, y]);
    assert.deepEqual(await lines(), []);

    await app.tell('choose Undo');
    await titled('A wrods');
    await app.tell('choose Redo');
    await titled('A words');
    assert.equal(await app.quit(), 0);
  }
);
