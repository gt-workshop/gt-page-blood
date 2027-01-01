// What the original showed in earlier runs. It doesn't change, so it plays a scene only once, and every run after that
// needs half the time. ./compare.mjs lets it play again before it says that something differs.
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { deserialize, serialize } from 'node:v8';
import { gunzipSync, gzipSync } from 'node:zlib';
import { sources } from './app/build.mjs';
import { browserVersion } from './browser.mjs';
import { get } from './get.mjs';

const here = new URL('./', import.meta.url);
const folder = join(
  process.env.GT_PAGE_CACHE ?? join(homedir(), '.cache/gt-page'),
  'compare-original'
);
/** For how many days a play is kept that nobody needs. */
const DAYS = 3;

/** A scene file with all others that it takes something from. */
function withImports(file, known = new Set()) {
  if (known.has(file)) return [];
  known.add(file);
  const text = readFileSync(new URL(`scenes/${file}`, here), 'utf8');
  const others = text.matchAll(/ from '\.\/([\w-]+\.mjs)'/g);
  return [text, ...others.flatMap(([, name]) => withImports(name, known))];
}

/** This tool, without its scenes and its tests. */
const tool = () =>
  ['.', 'app', 'page'].flatMap((place) =>
    readdirSync(new URL(`${place}/`, here))
      .filter((name) => name.endsWith('.mjs'))
      .toSorted()
      .map((name) => readFileSync(new URL(`${place}/${name}`, here)))
  );

/** Which original this is. Only a build says so in the names of its files. */
async function version(url) {
  const page = await get(url).then((response) => response.text());
  return /\/assets\/[\w.-]+-[\w-]{8}\.js\b/.test(page)
    ? page.replaceAll(/\b\d{13}\b/g, 'now')
    : undefined;
}

/**
 * What the original at this address has shown, in scenes that are played with these `options`. Gives nothing if that
 * isn't a build and may change. If `isFresh`, everything plays again.
 */
export async function openKept(url, options, isFresh) {
  const original = await version(url);
  if (!original) return undefined;
  const common = createHash('sha256');
  for (const part of [
    original,
    browserVersion,
    process.version,
    JSON.stringify(options),
    ...tool(),
    ...sources(),
  ])
    common.update(part).update('\0');
  const files = new Map();
  const path = ({ file, group, name }) => {
    const text = files.getOrInsertComputed(file, () =>
      withImports(file).join('\0')
    );
    const key = common.copy().update(`${text}\0${group}\0${name}`);
    return join(folder, key.digest('hex').slice(0, 32));
  };
  mkdirSync(folder, { recursive: true });
  return {
    find(scene) {
      if (isFresh) return undefined;
      const from = path(scene);
      try {
        const captures = deserialize(gunzipSync(readFileSync(from)));
        const now = new Date();
        utimesSync(from, now, now);
        return { captures, isKept: true };
      } catch {
        // It isn't there, or somebody throws it away at this moment.
        return undefined;
      }
    },
    /** A play that ended early isn't worth keeping, because the machine may have been too busy. */
    keep(scene, { captures, failure }) {
      if (failure) return;
      const to = path(scene);
      const unfinished = `${to}.${process.pid}`;
      writeFileSync(unfinished, gzipSync(serialize(captures), { level: 1 }));
      renameSync(unfinished, to);
    },
    /** Throws away what nobody has needed for a while. */
    tidy() {
      for (const name of readdirSync(folder)) {
        const one = join(folder, name);
        const used = statSync(one, { throwIfNoEntry: false })?.mtimeMs;
        if (Date.now() - used > DAYS * 86_400_000) rmSync(one, { force: true });
      }
    },
  };
}
