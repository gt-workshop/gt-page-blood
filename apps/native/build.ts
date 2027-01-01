/**
 * Makes the app for this computer, ready to run.
 *
 * `--resources=FOLDER` only writes the files that the program for Windows needs
 * beside itself, because a computer with Windows can't make all of them.
 */
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { about } from './build/about.ts';
import { makeFolder, makeLocalMacApp } from './build/app.ts';
import { HERE } from './build/program.ts';
import { writeResources } from './build/resources.ts';

const { values } = parseArgs({ options: { resources: { type: 'string' } } });

async function make() {
  if (values.resources) {
    const folder = resolve(values.resources);
    await writeResources(folder, about('release'));
    return folder;
  }
  return process.platform === 'darwin'
    ? makeLocalMacApp(HERE, 'local')
    : makeFolder(HERE);
}

const started = performance.now();
const path = await make();
const took = ((performance.now() - started) / 1000).toFixed(0);
console.warn(`${path} is ready after ${took} s`);
