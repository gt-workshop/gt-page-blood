// Letters that our own fonts don't have. They come from the fonts of the system, so they are other ones on each.
import { code, h, library, marked, p } from '../documents.mjs';

export const covers = ['editor/page.css'];

const SCRIPTS = [
  'Żółć, Tiếng Việt, ğşı',
  'Ξεσκεπάζω την ψυχή',
  'Съешь ещё этих булок',
  'השועל קפץ מעל הכלב',
  'الثعلب يقفز فوق الكلب',
  'नमस्ते दुनिया',
  'শুভ সকাল',
  'வணக்கம் உலகம்',
  'สวัสดีชาวโลก',
  '안녕하세요 세계',
  'こんにちは世界',
  '你好，世界',
];
const SIGNS = [
  '😀 👍🏽 👩‍👩‍👧 🇯🇵 🏳️‍🌈 ❤️ 1️⃣',
  '☺ ☎ ✈ ✂ ☀ ♥ ✔ ★ ☐ ☑',
  '← → ⇒ ↯ ↵ ⌘ ⌥ ⇧',
  '∑ ∫ √ ≤ ≠ ∞ ∈ ℝ ½ ⅔',
  '■ □ ▲ ● ◆ ▒ ─│┌┐',
  '€ £ ¥ ₹ ₿ № § ¶ † ‰',
];
/** A text as it is, bold and slanted. */
const ways = (text) =>
  p(text, ' — ', marked(text, 'strong'), ' — ', marked(text, 'em'));

const shows = (name, lines, program) => ({
  name,
  stored: {
    documents: library({
      title: `${lines[0].slice(0, 7)} ${name}`,
      content: [h(2, lines.at(-1)), ...lines.map(ways), code('js', program)],
    }),
  },
  async play({ scroll, capture }) {
    await capture('at the top');
    await scroll({ x: 640, y: 500 }, 3000);
    await capture('at the end');
  },
});
export const scenes = [
  shows('of many scripts', SCRIPTS, "const 名前 = 'значение'; // مثال"),
  shows('emoji and signs', SIGNS, "log('✓ 😀 → ∞'); // ─│┌┐ ▒"),
];
