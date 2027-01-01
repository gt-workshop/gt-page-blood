/** Makes the app for this computer, ready to run. */
import { makeFolder, makeLocalMacApp } from './build/app.ts';
import { HERE } from './build/program.ts';

const started = performance.now();
const path =
  process.platform === 'darwin'
    ? await makeLocalMacApp(HERE, 'local')
    : await makeFolder(HERE);
const took = ((performance.now() - started) / 1000).toFixed(0);
console.warn(`${path} is ready after ${took} s`);
