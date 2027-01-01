// Starts the engines of Safari and Firefox.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const playwright = createRequire(
  new URL('../../../apps/web/package.json', import.meta.url)
)('playwright-core');
const here = (name) => fileURLToPath(new URL(name, import.meta.url));

/**
 * Linux moves the edges of letters onto pixels, and how far depends on what else their font has. The new version first loads
 * only parts of its fonts, and so nothing may move here, as in the pictures from Chrome. Each engine has its own setting.
 */
const STILL = {
  firefox: {
    env: { ...process.env, FONTCONFIG_FILE: here('linux/firefox.conf') },
  },
  webkit: { args: [`--config-file=${here('linux/webkit.ini')}`] },
};

export const launch = (engine) =>
  playwright[engine].launch(process.platform === 'linux' ? STILL[engine] : {});
