/**
 * Which version of a page a visitor gets: the one that offers the installer
 * for their computer. These are the rules of `detect_installer` in
 * `packages/site` in the words that Vercel reads, and a test compares both.
 */
import type { Installer } from '#blood/site/site.js';
import type { Has } from '../build/site.ts';

/** A `User-Agent` with one of these patterns somewhere, in capitals or not. */
const says = (...patterns: string[]): Has => ({
  type: 'header',
  key: 'user-agent',
  value: `.*(?:${patterns.map(anyCase).join('|')}).*`,
});
const anyCase = (pattern: string) =>
  pattern.replace(/(?<!\\)[a-z]/g, (c) => `[${c.toUpperCase()}${c}]`);

const linux = says('linux');
const arm = says('aarch64', 'arm64');
const debian = says('\\b(?:ubuntu|debian)\\b');

/** The first that fits counts, and the last one is for everybody else. */
export const visitors: { has?: Has[]; installer?: Installer }[] = [
  {
    has: [
      says('android', 'iphone', 'ipad', 'ipod', 'mobile', 'cros', 'chrome os'),
    ],
  },
  { has: [says('windows', 'win32', 'win64')], installer: 'windows' },
  {
    has: [says('macintosh', 'macintel', 'mac os x', 'macos')],
    installer: 'macos',
  },
  {
    has: [
      linux,
      says('\\b(?:i[3-6]86|armv\\d\\w*|ppc\\w*|riscv\\w*|s390\\w*)\\b'),
    ],
  },
  { has: [linux, arm, debian], installer: 'linux-arm64-deb' },
  { has: [linux, arm], installer: 'linux-arm64' },
  { has: [linux, debian], installer: 'linux-x64-deb' },
  { has: [linux], installer: 'linux-x64' },
  {},
];
