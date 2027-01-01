// The original as the app, for scenes of what only the app has. Its page and the part around it, which Electron runs
// in a process of its own, are built once from apps/page and apps/desktop, and kept until something there changes.
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const page = join(root, 'apps/page');
const desktop = join(root, 'apps/desktop');
const grader = join(root, 'node_modules/gt-grader-typescript/dist');
const cache = join(
  process.env.GT_PAGE_CACHE ?? join(homedir(), '.cache/gt-page'),
  'compare-app'
);

/** Everything that the build depends on. */
const places = [
  join(page, 'src'),
  join(page, 'desktop'),
  join(page, 'public'),
  join(page, 'scripts'),
  join(page, 'vite.desktop.config.ts'),
  join(desktop, 'src'),
  join(root, 'pnpm-lock.yaml'),
  fileURLToPath(import.meta.url),
];
/** What a build makes is no source. */
const isMade =
  /\/(?:src\/routeTree\.gen\.ts|public\/(?:vendor\.js|celsus\.png|oauth\/logo\.png))$/;

function files(path) {
  if (!statSync(path).isDirectory()) return isMade.test(path) ? [] : [path];
  return readdirSync(path)
    .toSorted()
    .flatMap((name) => files(join(path, name)));
}
/** Their names and contents. */
export const sources = () =>
  places
    .flatMap(files)
    .flatMap((path) => [path.slice(root.length), readFileSync(path)]);

/** Settings for a Google project that only ../google.mjs knows. */
export const google = {
  VITE_GOOGLE_CLIENT_ID: 'test-client',
  VITE_GOOGLE_DESKTOP_CLIENT_ID: 'test-app.apps.googleusercontent.com',
  VITE_GOOGLE_API_KEY: 'test-key',
  VITE_GOOGLE_APP_ID: '1234',
};

async function buildPage(folder) {
  const { resolve } = createRequire(join(page, 'package.json'));
  const { build } = await import(pathToFileURL(resolve('vite')));
  const { buildInstallerArt } = await import(
    pathToFileURL(join(page, 'scripts/installerArt.ts'))
  );
  await buildInstallerArt();
  Object.assign(process.env, google);
  await build({
    configFile: join(page, 'vite.desktop.config.ts'),
    logLevel: 'error',
    build: { outDir: folder, emptyOutDir: true },
    resolve: {
      // The checks that the original was written with, as they were published.
      alias: [
        { find: /^gt-grader$/, replacement: join(grader, 'index.js') },
        {
          find: /^gt-grader\/plugins$/,
          replacement: join(grader, 'plugins.js'),
        },
      ],
    },
    plugins: [
      {
        // The app's page has an address of its own, gtpage://app, which a browser doesn't know.
        name: 'the app in a browser',
        enforce: 'pre',
        transform(code, id) {
          if (!id.endsWith('/library/platform.ts')) return undefined;
          const changed = code.replace('location.origin === appOrigin', 'true');
          if (changed === code)
            throw new Error('platform.ts asks for the app in another way now');
          return changed;
        },
      },
    ],
  });
}

/** ./host.mjs runs this with a clock, files and a network of its own. */
async function buildHost(file) {
  const { build } = createRequire(join(desktop, 'package.json'))('esbuild');
  const prompts = await import(
    pathToFileURL(join(page, 'src/remix/prompts.server.ts'))
  );
  const { outputFiles } = await build({
    stdin: {
      resolveDir: join(desktop, 'src'),
      contents: `
        export { createHost } from './host.ts';
        export { asset } from './assets.ts';
        export { frameShell } from '../../page/src/remix/frameShell.ts';
      `,
    },
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    target: 'node24',
    define: { 'import.meta.env': 'undefined' },
    plugins: [
      {
        name: 'prompts',
        setup: ({ onLoad }) =>
          onLoad({ filter: /prompts\.server\.ts$/ }, () => ({
            contents: JSON.stringify(prompts),
            loader: 'json',
          })),
      },
    ],
  });
  writeFileSync(file, outputFiles[0].contents);
}

/** Gives the folder with the built page, and the file with the part around it. */
export async function buildApp() {
  const hash = createHash('sha256');
  for (const part of sources()) hash.update(part);
  const folder = join(cache, hash.digest('hex').slice(0, 16));
  const built = { page: join(folder, 'page'), host: join(folder, 'host.cjs') };
  if (existsSync(folder)) return built;
  console.error('Building the original as the app, once.');
  mkdirSync(cache, { recursive: true });
  for (const name of readdirSync(cache)) {
    const old = join(cache, name);
    const days = (Date.now() - statSync(old).mtimeMs) / 86_400_000;
    if (days > 7) rmSync(old, { recursive: true, force: true });
  }
  const unfinished = mkdtempSync(join(cache, 'new-'));
  try {
    await buildPage(join(unfinished, 'page'));
    await buildHost(join(unfinished, 'host.cjs'));
    renameSync(unfinished, folder);
  } catch (error) {
    rmSync(unfinished, { recursive: true, force: true });
    // Somebody else may have been faster.
    if (!existsSync(folder)) throw error;
  }
  return built;
}
