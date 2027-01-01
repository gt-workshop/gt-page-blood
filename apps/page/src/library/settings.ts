import { defaultDifficulty } from 'gt-grader/plugins';
import type { IssueType } from '../grading/checks.ts';
import type { Settings } from '../grading/document.ts';

export const defaultSettings: Settings = {
  target: {
    hard: defaultDifficulty.hard,
    veryHard: defaultDifficulty.veryHard,
  },
  // Most adverbs are not a problem, so writers can choose this check.
  disabled: ['english.adverb'],
};

function isIssueType(id: unknown): id is IssueType {
  if (typeof id !== 'string') return false;
  const parts = id.split('.');
  return parts.length === 2 && parts.every((part) => part.trim().length > 0);
}

// Read only current writing preferences from storage or a saved editor.
export function readSettings(value: unknown): Settings | undefined {
  if (
    !value ||
    typeof value !== 'object' ||
    !('target' in value) ||
    !('disabled' in value)
  )
    return;
  const { target, disabled } = value;
  if (
    !target ||
    typeof target !== 'object' ||
    !('hard' in target) ||
    !('veryHard' in target) ||
    !Array.isArray(disabled) ||
    !disabled.every(isIssueType)
  )
    return;
  const { hard, veryHard } = target;
  if (
    typeof hard !== 'number' ||
    typeof veryHard !== 'number' ||
    !Number.isInteger(hard) ||
    !Number.isInteger(veryHard) ||
    hard < 1 ||
    hard >= veryHard ||
    veryHard > 18
  )
    return;
  return { target: { hard, veryHard }, disabled };
}

/** Read saved preferences. Ones saved before the adverb check became optional
 * list only the checks the writer turned off, so turn it off for them once. */
export function loadSettings(current: unknown, earlier: unknown): Settings {
  const settings = readSettings(current);
  if (settings) return settings;
  const old = readSettings(earlier);
  if (!old) return defaultSettings;
  return {
    ...old,
    disabled: [...new Set([...old.disabled, ...defaultSettings.disabled])],
  };
}
