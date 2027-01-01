/** What the app knows about itself. It reads this from `about.json`: see `packages/app/native/start.blood`. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import manifest from '../package.json' with { type: 'json' };
import { root } from './folders.ts';

/** What the systems and people call it. All versions have to keep these, so that one can take the place of another. */
export const ID = 'com.generaltranslation.page';
export const { productName: NAME, version: VERSION } = manifest;
/** Who makes it, without the address. */
export const AUTHOR = manifest.author.replace(/ <.*/, '');
/** What the program is called on Linux. Its window goes by the same name there. */
export const LINUX_PROGRAM = 'gt-page';

/**
 * Who a build is for. Only a `release` keeps its secrets under the app's own
 * name. The two others leave these alone, each with a name of its own.
 */
export type Build = 'development' | 'local' | 'release';

/** The names that Google knows GT Page by. None of them is secret. */
type Google = {
  client: string;
  desktopClient: string;
  project: string;
  key: string;
};
export type About = {
  version: string;
  /** The version of gt-grader that it has. */
  grader: string;
  build: Build;
  /**
   * Which app this is for a Mac's keychain. The keychain asks people again when
   * another one wants what it keeps, and so the app does that only when they
   * have asked for something.
   */
  identity: string;
  google: Google;
};

/** `team` is who signs a release. Other builds are another app for the keychain each time. */
export function about(build: Build, team?: string): About {
  const { version } = JSON.parse(
    readFileSync(join(root, 'npm/grader/package.json'), 'utf8')
  ) as { version: string };
  const own = build === 'release' ? 'release' : `${build}:${Date.now()}`;
  const identity = team ? `team:${team}` : own;
  return {
    version: VERSION,
    grader: version,
    build,
    identity,
    google: google(),
  };
}

/** What a system calls a build. Mac keeps apart what several of them are allowed to do. */
export const idOf = (build: Build) =>
  ({ development: `${ID}.dev`, local: `${ID}.local`, release: ID })[build];

/** Takes only these names from the files of the original, and never another one. They come from the environment first. */
function google(): Google {
  const files = ['.env', '.env.local'].map((name) =>
    join(root, 'apps/page', name)
  );
  const found: NodeJS.Dict<string> = Object.assign(
    {},
    ...files
      .filter(existsSync)
      .map((file) => parseEnv(readFileSync(file, 'utf8'))),
    process.env
  );
  return {
    client: found.VITE_GOOGLE_CLIENT_ID ?? '',
    desktopClient: found.VITE_GOOGLE_DESKTOP_CLIENT_ID ?? '',
    project: found.VITE_GOOGLE_APP_ID ?? '',
    key: found.VITE_GOOGLE_API_KEY ?? '',
  };
}
