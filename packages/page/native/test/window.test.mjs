// Somebody uses GT Page at random, in a window that nobody sees. Nothing may end the program, what is in the document always
// has to be something that the original could have as well, and in the end it is on the disk.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from '../../../../tools/bloodjs/kept.mjs';
import { Chance } from '../../../../tools/bloodjs/test/chance.mts';
import { isNew, seedsOr } from '../../../../tools/bloodjs/test/seeds.mts';
import {
  places,
  writeResources,
} from '../../../../tools/compare/native/build.mjs';
import { makeHome } from '../../../../tools/compare/native/home.mjs';
import { NativeWindow } from '../../../../tools/compare/native/window.mjs';
import { World } from '../../../../tools/compare/native/world.mjs';
import { schema, state } from '../../../doc/test/original.mjs';
import { randomAccounts, randomLibrary, randomStep } from './somebody.mjs';

const root = fileURLToPath(new URL('../../../..', import.meta.url));
const [STEPS, AT_ONCE] = [150, 2];
/** The program alone takes some minutes at GitHub. */
const timeout = 2_400_000;
const SIZES = [
  [1280, 800],
  [700, 500],
  [420, 360],
];

/** The document, if the original could have it with what is selected there. Otherwise this fails. */
function checked({ doc, selected: [type, anchor, head] }) {
  const node = schema.nodeFromJSON(doc);
  node.check();
  const { $head } = state.Selection.fromJSON(node, { type, anchor, head });
  assert(type !== 'text' || $head.parent.inlineContent, 'A cursor in no text');
  return node;
}
/** Whether one of the files in the library has this document. */
const isKept = (home, node) =>
  readdirSync(join(home, 'documents'))
    .filter((name) => name.endsWith('.json'))
    .map((name) => readFileSync(join(home, 'documents', name), 'utf8'))
    .some((text) => schema.nodeFromJSON(JSON.parse(text).content).eq(node));

/** What happens outside of the window. */
function tell({ accounts, outside }, what, address) {
  if (what === 'allow') accounts.github.allow();
  else outside[what](address);
}

/** Somebody uses the window for a while. Says what went wrong, if anything did. */
async function use(seed, program, resources) {
  const c = new Chance(seed);
  const documents = randomLibrary(c);
  const home = mkdtempSync(join(tmpdir(), 'somebody-'));
  const world = await new World(randomAccounts(c), home).open();
  const raw = world.computer.settings;
  makeHome(home, {
    stored: { documents, raw },
    theme: c.pick(['light', 'dark']),
  });
  let size = c.pick(SIZES);
  const window = new NativeWindow({
    ...{ program, resources, home, size, world: world.url },
    scale: c.pick([2, 2, 1.25]),
    hasBars: c.is(0.2),
    isHeard: c.is(0.3),
  });
  const did = [];
  const look = async (order) =>
    (await window.ask({ ...order, document: true })).document;
  try {
    let now = await look({ open: documents[0].id });
    for (let i = 0; i < STEPS; i++) {
      const { name, orders } = randomStep(
        c,
        size,
        documents.map(({ id }) => id),
        now.at
      );
      did.push(name);
      for (let said, next; !(next = orders.next(said)).done; ) {
        const order = next.value;
        did[i] += ` ${JSON.stringify(order)}`;
        said = order.world
          ? tell(world, ...order.world)
          : await window.ask(order);
        size = order.size ?? size;
      }
      now = await look();
      if (!now.doc) now = await look({ open: c.pick(documents).id });
      if (now.doc) checked(now);
    }
    did.push('the end');
    now = await look({ pass: 5000 });
    await window.close();
    assert(!now.doc || isKept(home, checked(now)), 'The text was not saved');
  } catch (error) {
    return `SEED=${seed} in step ${did.length}: ${error.message}\n  ${did.slice(-5).join('\n  ')}`;
  } finally {
    window.child.kill();
    if (!window.isGone) await once(window.child, 'close');
    world.close();
    rmSync(home, { recursive: true, maxRetries: 9 });
  }
}

test('somebody does anything in the window', { timeout }, async () => {
  const folder = mkdtempSync(join(tmpdir(), 'page-native-'));
  const program = join(folder, basename(places.program));
  const resources = join(folder, 'files');
  const wrong = [];
  try {
    await writeResources(resources);
    build(
      process.env.BLOOD ?? 'blood',
      ['build', 'page.native.trial.main', '--symbols', '-o', program],
      { cwd: root }
    );
    const seeds = seedsOr(1, isNew ? 48 : 12);
    const work = async () => {
      for (let seed; (seed = seeds.shift()) !== undefined; ) {
        const said = await use(seed, program, resources);
        if (said) wrong.push(said);
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));
  } finally {
    rmSync(folder, { recursive: true });
  }
  assert.equal(wrong.length, 0, `\n${wrong.join('\n\n')}`);
});
