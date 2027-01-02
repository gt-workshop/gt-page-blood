// The system that a test plays. That is the one of this computer, or with SYSTEM another one: Chrome for a Mac can also edit as on
// Windows or Linux, so somebody can look here for what it only does there.

const HERE = { darwin: 'Mac', win32: 'Windows' }[process.platform] ?? 'Linux';
export const system = process.env.SYSTEM || HERE;
export const isMac = system === 'Mac';
/** Whether Chrome only acts as if this was that system. */
export const isActed = system !== HERE;
/** The system that Chrome was built for. How far a page goes and how long a drag takes depends on that alone. */
export const builtFor = HERE;

/** What a page sees of each system, and Chromium's number for how people edit there (`editingBehaviorType` in `settings.json5`). */
const SYSTEMS = {
  Mac: { platform: 'MacIntel', behavior: 0 },
  Windows: { platform: 'Win32', behavior: 1 },
  Linux: { platform: 'Linux x86_64', behavior: 2 },
};
const { platform, behavior } = SYSTEMS[system];

/** What makes Chrome act, for its start. */
export const ARGS = isActed
  ? [
      `--blink-settings=editingBehaviorType=${behavior},selectTrailingWhitespaceEnabled=${system === 'Windows'}`,
    ]
  : [];
/** Lets a page believe it, before anything in it runs. */
export async function act(page) {
  if (!isActed) return;
  await page.addInitScript((platform) => {
    Object.defineProperty(Navigator.prototype, 'platform', {
      get: () => platform,
    });
  }, platform);
}
