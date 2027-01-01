// Words in languages that are written without spaces between them: what a double click selects, where Alt with an arrow stops,
// what Alt+Backspace takes away, and what a right click is for.
import { library, p } from '../documents.mjs';

export const covers = ['editor/context.ts'];

/** A sentence in each, a word of it, and another one that the keys behind the first don't delete. */
const TEXTS = {
  Chinese: ['我们在学校学习中文，今天天气很好。', '学习', '天气'],
  Japanese: [
    '東京のコンピューターショップで新しいノートパソコンを買いました。',
    'ショップ',
    '東京',
  ],
  Thai: ['ฉันเรียนภาษาไทยที่โรงเรียนทุกวัน', 'ภาษา', 'เรียน'],
  Lao: ['ຂ້ອຍຮຽນພາສາລາວຢູ່ໂຮງຮຽນທຸກມື້', 'ພາສາ', 'ຂ້ອຍ'],
  Khmer: ['ខ្ញុំរៀនភាសាខ្មែរនៅសាលារៀនរាល់ថ្ងៃ', 'ភាសាខ្មែរ', 'ខ្ញុំ'],
  Burmese: ['ကျွန်တော်သည်ကျောင်းတွင်မြန်မာစာကိုသင်ယူနေပါသည်။', 'မြန်မာ', 'ကျောင်း'],
};

export const scenes = Object.entries(TEXTS).map(([name, [text, one, two]]) => ({
  name,
  stored: { documents: library({ title: name, content: [p(text)] }) },
  async play({ clickText, press, capture }) {
    await clickText(one, { times: 2 });
    await capture('a double click');
    await press('Alt+ArrowRight', { times: 2 });
    await press('Alt+Shift+ArrowLeft');
    await capture('Alt with the arrows');
    await press('ArrowRight');
    await press('Alt+Backspace');
    await press('Alt+Delete');
    await capture('Alt with Backspace and Delete');
    await clickText(two, { button: 'right' });
    await capture('a right click');
  },
}));
