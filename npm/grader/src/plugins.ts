// Bundle only the matchers here, keeping segmentation and scoring out.
import type { Rule } from '../../build/grader/en.js';
import { englishPlugin, sentenceDifficulty } from '../../build/npm/grader.js';

export { passages } from '../../build/npm/core.js';
export {
  defaultDifficulty,
  sentenceDifficulty,
  type DifficultyOptions,
} from '../../build/npm/grader.js';
export { definePlugin } from '../../core/src/contract.js';
export type { Issue, Plugin, PluginContext } from '../../core/src/contract.js';

const english =
  <const Name extends Rule>(name: Name) =>
  () =>
    englishPlugin(name);

export const passive = /* @__PURE__ */ english('passive');
export const hiddenAction = /* @__PURE__ */ english('hiddenAction');
export const weakVerbUse = /* @__PURE__ */ english('weakVerbUse');
export const qualifier = /* @__PURE__ */ english('qualifier');
export const filler = /* @__PURE__ */ english('filler');
export const complex = /* @__PURE__ */ english('complex');
export const negativeOrIndirect = /* @__PURE__ */ english('negativeOrIndirect');
export const intensifier = /* @__PURE__ */ english('intensifier');
export const adverb = /* @__PURE__ */ english('adverb');

/** The default US English checks in order, ready to extend or filter.
 * Add `adverb()` to flag every adverb. */
export const defaultPlugins = /* @__PURE__ */ Object.freeze([
  sentenceDifficulty(),
  passive(),
  hiddenAction(),
  weakVerbUse(),
  qualifier(),
  filler(),
  complex(),
  negativeOrIndirect(),
  intensifier(),
]);
