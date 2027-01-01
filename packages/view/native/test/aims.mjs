// Fingers that come down on small things and just beside them, on pages by chance. Chrome finds out which of them is meant.
import { randomFrom } from '../../../lines/native/test/paragraphs.mjs';
import { named, session, show, tap } from './pages.mjs';

const CSS = `
  .all { padding: 12px; width: 324px; box-sizing: border-box }
  .line { display: flex; align-items: center; box-sizing: border-box; padding: 0 9px; margin: 0 0 9px }
  .low { height: 12px }
  .usual { height: 30px }
  .high { height: 44px }
  .close { gap: 2px }
  .apart { gap: 9px }
  .line > * { display: block; flex: none; box-sizing: border-box; margin: 0; padding: 0; border: 0 }
  .line > .tiny { width: 8px; height: 8px }
  .line > .small { width: 16px; height: 16px }
  .line > .long { width: 60px; height: 20px }
  .line > .tall { width: 20px; height: 40px }
  .line > .words { width: 50px; height: 20px; line-height: 20px; white-space: nowrap }
  .tint:hover, [aria-current]:hover { background: #eee }
  :focus-visible { outline: 2px solid #00f }
`;
const HEARS = ['PointerDown', 'MouseMove', 'MouseDown', 'Click', 'Focus'];

/** Things that a tap could be meant for, or not. */
const KINDS = [
  [8, ['button', { hears: HEARS }]],
  [2, ['button', { given: [['disabled', '']] }]],
  [2, ['input', { given: [['type', 'checkbox']], hears: ['Change'] }]],
  [2, ['div', { looks: 'tint' }]],
  [1, ['div', { given: [['aria-current', 'true']] }]],
  [1, ['div', { given: [['tabindex', '-1']] }]],
  [2, ['div', {}]],
];
const TEXTS = [
  [2, ['a', { given: [['href', '#nowhere']] }]],
  [3, ['span', {}]],
  [2, ['span', { hears: HEARS }]],
];
/** What fits into a line of each height. */
const SIZES = {
  low: ['tiny'],
  usual: ['tiny', 'small', 'small', 'long'],
  high: ['tiny', 'small', 'small', 'long', 'tall'],
};

/** A few lines of such things, and fingers that come down somewhere on them. */
export function aim(seed) {
  const r = randomFrom(seed);
  const lines = [named(0, 'div', 'all', { class: 'all' })];
  for (let n = 0; n < 4; n++) {
    const high = r.of(Object.keys(SIZES));
    const look = `line ${high} ${r.of(['close', 'apart'])} ${r.chance(0.2) ? 'tint' : ''}`;
    const hears = r.chance(0.3) ? HEARS : [];
    lines.push(named(1, 'div', `line${n}`, { class: look.trim(), hears }));
    for (let i = 0; i < 2 + r.below(4); i++) {
      const isText = high !== 'low' && r.chance(0.3);
      const [tag, { looks = '', ...more }] = r.mostly(isText ? TEXTS : KINDS);
      const size = `${isText ? 'words' : r.of(SIZES[high])} ${looks}`.trim();
      const text = isText ? 'ab cd' : '';
      const name = `${tag}${n}${i}`;
      lines.push(named(2, tag, name, { class: size, text, ...more }));
    }
  }
  const taps = Array.from({ length: 16 }, () =>
    tap(`line${r.below(4)}`, r.below(200) - 9, r.below(60) - 9)
  );
  return session([show(lines), ...taps.flat()], {
    ...{ css: CSS, name: `seed ${seed}`, fingers: true },
  });
}
