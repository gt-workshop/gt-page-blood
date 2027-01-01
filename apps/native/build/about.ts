/** What the app knows about itself. It reads this from `about.json`: see `packages/app/native/start.blood`. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import manifest from '../package.json' with { type: 'json' };
import { root } from './folders.ts';

/** What the systems and people call it. All versions have to keep these, so that one can take the place of another. */
export const ID = 'com.generaltranslation.page';
export const { productName: NAME, version: VERSION } = manifest;

/**
 * Who a build is for. Only a `release` keeps its secrets under the app's own
 * name. The two others leave these alone, each with a name of its own.
 */
export type Build = 'development' | 'local' | 'release';

export type About = {
  version: string;
  /** The version of gt-grader that it has. */
  grader: string;
  build: Build;
  /** The public name of another app at GitHub, in place of ours. */
  github?: string;
};

export function about(build: Build): About {
  const { version } = JSON.parse(
    readFileSync(join(root, 'npm/grader/package.json'), 'utf8')
  ) as { version: string };
  return { version: VERSION, grader: version, build, github: githubApp() };
}

/** What a system calls a build. Mac keeps apart what several of them are allowed to do. */
export const idOf = (build: Build) =>
  ({ development: `${ID}.dev`, local: `${ID}.local`, release: ID })[build];

/** Takes only this one name, which is public, and never another one from that file. */
function githubApp() {
  const local = join(root, 'apps/page/.env.local');
  const name =
    process.env.GT_PAGE_GITHUB_CLIENT_ID ??
    (existsSync(local)
      ? parseEnv(readFileSync(local, 'utf8')).GT_PAGE_GITHUB_CLIENT_ID
      : undefined);
  return name?.trim() || undefined;
}
