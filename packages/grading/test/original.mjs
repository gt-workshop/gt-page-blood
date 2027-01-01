// The grading of the original. Its grader is the last version in TypeScript, which ours is compared with too.
import { registerHooks } from 'node:module';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const grader = pathToFileURL(
  join(realpathSync(join(root, 'node_modules/gt-grader-typescript')), 'dist/')
).href;
const MODULES = { 'gt-grader': 'index.js', 'gt-grader/plugins': 'plugins.js' };
registerHooks({
  resolve: (name, context, next) =>
    name in MODULES
      ? { url: grader + MODULES[name], shortCircuit: true }
      : next(name, context),
});

const page = realpathSync(join(root, 'apps/page'));
const load = (path) => import(pathToFileURL(join(page, 'src', path)).href);
const library = (name) =>
  import(pathToFileURL(join(page, 'node_modules', name, 'dist/index.js')).href);

export const { schema } = await load('editor/schema.ts');
export const { parseMarkdown } = await load('editor/markdown.ts');
export const { analyze, createAnalyzer } = await load('grading/analyze.ts');
export const { project } = await load('grading/document.ts');
export const { blockFormat } = await load('grading/fences.ts');
export const { externalFindings, mapReport, prepare, projectEdit } = await load(
  'grading/projection.ts'
);
export const { valueRanges } = await load('grading/values.ts');
export const { readYaml } = await load('grading/yaml.ts');
export const grading = await load('grading/index.ts');
export const model = await library('prosemirror-model');
export const state = await library('prosemirror-state');
export const view = await library('prosemirror-view');
