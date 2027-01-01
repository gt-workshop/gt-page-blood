/** The rules that Vercel reads say the same as the function in Blood that they repeat. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectInstaller } from '#blood/site/site.js';
import { seedOr } from '../../../tools/bloodjs/test/seeds.mts';
import { find } from '../serve/routes.ts';
import { visitors } from '../page/visitors.ts';

const config = {
  routes: visitors.map(({ has, installer }) => ({
    src: '^/$',
    has,
    headers: { installer: installer ?? 'none' },
  })),
};
const byRules = (agent: string) =>
  find(
    config,
    { path: '/', search: '', headers: { 'user-agent': agent } },
    () => false
  ).headers.installer;
const byBlood = (agent: string) =>
  detectInstaller({
    agent,
    platform: '',
    touches: 0,
    processor: '',
    bits: '',
  }) ?? 'none';

const AGENTS = [
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0',
  'Mozilla/5.0 (X11; Linux aarch64; rv:146.0) Gecko/20100101 Firefox/146.0',
  'Mozilla/5.0 (X11; Debian; Linux arm64) Gecko/20100101 Firefox/146.0',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  'Linux armv7l',
  'curl/8.7.1',
  '',
];
/** Words that decide, in ways that they come, and some that look like them. */
const WORDS =
  `Linux linux LINUX X11 x86_64 aarch64 arm64 ARM64 Ubuntu ubuntus Debian (debian) myi686 i686 i386
  i786 armv armv7l armv8 ppc64le ppc riscv64 riscv s390x s390 Windows Win32 Win64 Windowsx MacIntel Macintosh
  Mac_OS_X macOS Android iPhone iPad iPod Mobile CrOS Chrome_OS Chrome/143 Gecko 32-bit`
    .split(/\s+/)
    .map((word) => word.replaceAll('_OS', ' OS').replaceAll('OS_', 'OS '));

test('every visitor gets the version for their computer', () => {
  for (const agent of AGENTS) assert.equal(byRules(agent), byBlood(agent));
  const seed = seedOr(1);
  let state = seed;
  const below = (limit: number) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % limit;
  };
  for (let i = 0; i < 20_000; i++) {
    const agent = Array.from(
      { length: 1 + below(5) },
      () => WORDS[below(WORDS.length)]
    ).join([' ', '; ', '/'][below(3)]);
    assert.equal(byRules(agent), byBlood(agent), `${agent} (seed ${seed})`);
  }
});
