// Plays random sessions in Chrome and in ours, each until both differ.
import { openChrome } from './chrome.mjs';
import { player } from './ours.mjs';
import { randomSession } from './sessions.mjs';

/**
 * What Chrome does differently, each with a reason not to do the same. `was` is what Chrome's field held before the step.
 * Chrome keeps a line feed that somebody types apart from the text around it, and trips over that.
 */
const KNOWN = [
  {
    name: 'Chrome brings nothing back where a text with an empty line at its end was typed over',
    is: ({ name, was }) =>
      name === 'Meta+Shift+z' &&
      was.text.endsWith('\n') &&
      was.to === was.text.length,
  },
  {
    name: 'Chrome finds no word before a line that Enter has just begun',
    is: ({ name, was, before }) =>
      /^(Control\+)?Alt\+(Shift\+)?(ArrowLeft|Backspace|b)$/.test(name) &&
      was.text[was.from - 1] === '\n' &&
      before.some(({ key }) => key === 'Enter'),
  },
];

const EXACT = ['text', 'from', 'to', 'way', 'hasChanged', 'hasSelected'];
/** Scrolling can be a pixel of the screen apart, because both round something else. */
const isSame = (theirs, ours) =>
  EXACT.every((name) => theirs[name] === ours[name]) &&
  ['left', 'top'].every((name) => Math.abs(theirs[name] - ours[name]) <= 0.5);

export const nameOf = ({ kind, key, ctrl, alt, meta, shift }) =>
  kind === 'key'
    ? [ctrl && 'Control', alt && 'Alt', meta && 'Meta', shift && 'Shift', key]
        .filter(Boolean)
        .join('+')
    : kind;

/**
 * Plays a session for every seed, two at a time. Gives how many steps were the same, and every difference with the steps that
 * led to it.
 */
export async function compare(
  seeds,
  { length = 40, atOnce = 2, seconds = 80, scripts } = {}
) {
  const sessions = seeds.map((seed) => randomSession(seed, length, scripts));
  const ours = player()(sessions);
  const until = Date.now() + seconds * 1000;
  const found = { sessions: 0, steps: 0, differences: [] };
  const waiting = [...sessions.entries()];
  const work = async () => {
    const chrome = await openChrome();
    try {
      const page = await chrome.open();
      while (waiting.length > 0 && Date.now() < until) {
        const [n, session] = waiting.shift();
        const theirs = await page.play(session, (seen, i) =>
          isSame(seen, ours[n][i])
        );
        const at = theirs.length - 1;
        found.sessions++;
        found.steps += theirs.length;
        if (isSame(theirs[at], ours[n][at])) continue;
        found.steps--;
        const was =
          at > 0
            ? theirs[at - 1]
            : {
                text: session.text,
                from: session.text.length,
                to: session.text.length,
              };
        const step = {
          name: nameOf(session.steps[at]),
          was,
          before: session.steps.slice(0, at),
          theirs: theirs[at],
          ours: ours[n][at],
        };
        const known = KNOWN.find(({ is }) => is(step))?.name;
        found.differences.push({
          session,
          at,
          known,
          was,
          theirs: theirs[at],
          ours: ours[n][at],
        });
      }
    } finally {
      await chrome.close();
    }
  };
  await Promise.all(Array.from({ length: atOnce }, work));
  return found;
}
