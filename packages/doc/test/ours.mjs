// The document package built from Blood, both ways, and how tests hand it nodes of the original.
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { Chance, seed } from './random.mjs';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../../..', import.meta.url));

/** Builds a package: fast, or checked, which runs what native code runs. */
async function build(name, ...flags) {
  const dir = mkdtempSync(join(tmpdir(), `${name}-`));
  after(() => rmSync(dir, { recursive: true }));
  await run(
    join(root, 'tools/bloodjs/bloodjs'),
    ['build', name, '--emit', 'js', ...flags, '-o', dir],
    { cwd: root }
  );
  return import(pathToFileURL(join(dir, `${name}.js`)).href);
}
async function both(...flags) {
  const [doc, json, systems] = await Promise.all([
    build('doc', ...flags),
    build('json', ...flags),
    build('systems', ...flags),
  ]);
  return { doc, json, systems };
}
const [fast, checked] = await Promise.all([both('--fast'), both()]);
export const builds = [fast, checked];

/** A pool, and nodes that go in and out of it as JSON. Positions are in units of UTF-16 outside. */
export class Ours {
  constructor({ doc, json, systems }) {
    this.doc = doc;
    this.json = json;
    this.systems = systems;
    this.p = doc.Pool_new();
  }
  value(json) {
    return this.json.parse(JSON.stringify(json) ?? 'null');
  }
  text(value) {
    return this.json.Value_write(value);
  }
  read(node) {
    return this.doc.Pool_fromJson(this.p, this.value(node));
  }
  write(node) {
    return this.text(this.doc.Pool_toJson(this.p, node));
  }
  /** A fragment of the original, and ours. */
  both(fragment) {
    return [
      fragment,
      this.doc.Pool_fragmentFromJson(this.p, this.value(fragment.content)),
    ];
  }
  /** A slice of the original, and ours. */
  slice(slice) {
    return [
      slice,
      this.doc.Pool_sliceFromJson(this.p, this.value(slice.toJSON())),
    ];
  }
  writeSlice(slice) {
    return this.text(this.doc.Pool_sliceToJson(this.p, slice));
  }
  /** What is in a fragment, as a slice that has all of it. */
  writeAll(content) {
    return this.writeSlice({ content, openStart: 0, openEnd: 0 });
  }
  /** The position in our slice for one in the original's, and the other way around. */
  posInSlice(slice, units) {
    return (
      this.pos(this.#around(slice), units + slice.openStart) - slice.openStart
    );
  }
  unitsInSlice(slice, pos) {
    return (
      this.units(this.#around(slice), pos + slice.openStart) - slice.openStart
    );
  }
  #around({ content }) {
    return this.doc.Pool_nodeWith(
      this.p,
      { $: 'doc', format: 'page' },
      content
    );
  }
  /** The position in our node for one in the original's. */
  pos(node, units) {
    return this.doc.Pool_fromUnits(this.p, node, units);
  }
  units(node, pos) {
    return this.doc.Pool_toUnits(this.p, node, pos);
  }
}

/**
 * Runs something many times with both builds, and TIMES as often when that is set. Every run has a seed of its own,
 * which a failure tells.
 */
export function runs(name, often, compare) {
  const count = often * Number(process.env.TIMES ?? 1);
  test(name, () => {
    for (let i = 0; i < count; i++) {
      const own = (seed + i * 7919) >>> 0;
      try {
        compare(new Ours(fast), new Chance(own));
        // The checked build is much slower.
        if (i < count / 10) compare(new Ours(checked), new Chance(own));
      } catch (error) {
        throw new Error(`Run it again with SEED=${own}\n${error.message}`, {
          cause: error,
        });
      }
    }
  });
}
/** What a function gives, or `refused` when it throws. */
export function outcome(f) {
  try {
    return f();
  } catch (error) {
    if (error.name === 'BloodTrap' || error instanceof TypeError) throw error;
    return 'refused';
  }
}
