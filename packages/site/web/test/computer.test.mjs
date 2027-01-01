// What a browser says about the computer that it runs on.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from '../../../../tools/bloodjs/test/build.mjs';

const { fast } = await build(
  String.raw`
pub fn first() -> Option<installers.Installer> { site.web.installer() }
pub fn exact() -> Option<installers.Installer> needs { std.tasks.Tasks } { site.web.exact_installer() }`,
  ['installers', 'site.web'],
  { onlyFast: true }
);

const LINUX = 'Mozilla/5.0 (X11; Linux x86_64)';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';

/** The installers for a browser that says this, at once and after it was asked for its processor. */
async function offered(browser) {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      userAgent: LINUX,
      platform: 'Linux x86_64',
      maxTouchPoints: 0,
      ...browser,
    },
  });
  return [fast.first(), await fast.exact()];
}
const hints = (answer, more) => ({
  userAgentData: {
    platform: 'Linux',
    mobile: false,
    getHighEntropyValues: answer,
    ...more,
  },
});

test('Linux names its processor when the browser is asked', async () => {
  const arm = async (names) => {
    assert.deepEqual(names, ['architecture', 'bitness']);
    return { architecture: 'arm', bitness: '64' };
  };
  assert.deepEqual(await offered(hints(arm)), ['linux-x64', 'linux-arm64']);
  const old = async () => ({ architecture: 'x86', bitness: '32' });
  assert.deepEqual(await offered(hints(old)), ['linux-x64', undefined]);
});

test('a browser that says nothing about it keeps the first answer', async () => {
  const denied = async () => {
    throw new Error('Denied');
  };
  for (const browser of [hints(denied), hints(undefined), {}])
    assert.deepEqual(await offered(browser), ['linux-x64', 'linux-x64']);
});

test('phones and tablets get a choice', async () => {
  const none = [undefined, undefined];
  assert.deepEqual(await offered(hints(undefined, { mobile: true })), none);
  // An iPad says that it is a Mac, and Macs have no touch screen.
  const pad = { userAgent: MAC, platform: 'MacIntel' };
  assert.deepEqual(await offered({ ...pad, maxTouchPoints: 5 }), none);
  assert.deepEqual(await offered(pad), ['macos', 'macos']);
});
