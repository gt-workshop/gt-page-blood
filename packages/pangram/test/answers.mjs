// Made-up answers about a text, as Pangram gives them.
import { below, maybe, pick } from './texts.mjs';

/** What Pangram finds in the text. Mostly it is right, and sometimes one thing or another doesn't fit. */
export function answerTo(text) {
  // Pangram writes the text its own way.
  const source = maybe(2)
    ? text
    : text
        .trim()
        .replace(/\s+/gu, pick([' ', '\n', '  ']))
        .normalize(pick(['NFC', 'NFD']));
  const windows = [];
  const count = { ai: 0, assisted: 0, human: 0 };
  const chars = Array.from(source);
  let at = 0;
  while (at < chars.length && windows.length < 12) {
    const to = Math.min(chars.length, at + 1 + below(20));
    const from = maybe(6) ? Math.max(0, at - below(6)) : at;
    const label = maybe(40)
      ? 'Else'
      : pick(['AI-Generated', 'AI-Generated', 'AI-Assisted', 'Human Written']);
    const quote = chars.slice(from, to).join('');
    const units = maybe(3);
    const before = chars.slice(0, from).join('').length;
    const [a, b] = units ? [before, before + quote.length] : [from, to];
    const window = { label };
    if (!maybe(10)) {
      const [x, y] = maybe(3) ? ['start', 'end'] : ['start_index', 'end_index'];
      window[x] = maybe(60) ? a + 1 : a;
      window[y] = maybe(60) ? b + 1 : maybe(80) ? null : b;
    }
    if (!maybe(3))
      window.text = maybe(50)
        ? quote + '!'
        : maybe(4)
          ? quote.replace(/\s+/gu, ' ')
          : quote;
    if (maybe(3))
      window.confidence = pick(['High', 'Medium', 'Low', 'Other', 1]);
    if (maybe(3))
      window.calibrated_confidence = pick([
        0,
        0.5,
        0.964,
        1,
        1.5,
        -0.1,
        '0.5',
        null,
      ]);
    windows.push(window);
    if (label === 'AI-Generated') count.ai++;
    else if (label === 'AI-Assisted') count.assisted++;
    else count.human++;
    at = maybe(20) ? to + 1 : to;
  }
  const answer = {
    [pick(['windows', 'segments'])]: maybe(8) ? windows.toReversed() : windows,
  };
  if (source !== text || maybe(2))
    answer.text = maybe(60) ? source + ' more' : source;
  if (maybe(3)) answer.stage = maybe(10) ? 'STAGE_FAILED' : 'STAGE_SUCCESS';
  if (maybe(3)) answer.num_ai_segments = count.ai + (maybe(20) ? 1 : 0);
  if (maybe(3)) answer.num_ai_assisted_segments = count.assisted;
  if (maybe(3)) answer.num_human_segments = maybe(30) ? null : count.human;
  if (maybe(20)) answer.truncated = pick([true, false, 0, 1, '', 'yes', null]);
  if (maybe(20)) answer.segments_truncated = pick([true, false, {}, []]);
  return answer;
}
