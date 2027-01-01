// Long documents of the kind that people write: headings, paragraphs, lists, links and marked words, and in the
// sentences what the writing checks look for, about as often as in real texts. They are the same each time.
import { bullets, h, link, marked, p, title } from '../documents.mjs';

const SUBJECTS =
  'The river|Our neighbor|A small boat|The council|Every gardener|The old bridge|My sister|The market|A letter|The school|The doctor|Their garden|The ferry|Nobody in town|The last train';
const DOES =
  'crossed the field before noon|kept the door open all winter|found a way through the fog|sold apples and two kinds of bread|waited at the corner for an hour|wrote down the names of all the visitors|needed a new roof and a longer ladder|had a view of the harbor and the hills|brought the tools back on Monday|heard about the plan from a friend|took the long way around the lake|planted beans next to the wall';
const IS_DONE =
  'was measured by the engineers|was repaired in a single afternoon|was forgotten by everyone|was carefully painted by the children|was moved to another street|was utilized for additional storage';
const HOW = 'quickly|really|usually|finally|probably|carefully|simply|often';
const MORE =
  'although nobody had asked for it|because the road was closed|and the others followed a day later|while the lamps were still burning|so the meeting was postponed until approximately noon|in order to save some time|which surprised the people who had lived there for most of their lives|but the weather changed';

/** A long document with about so many words. */
export function story(name, words) {
  let state = words;
  /** One of several texts, by chance. */
  const pick = (texts) => {
    state = (Math.imul(state, 48271) + 11) & 0x7fffffff;
    const all = texts.split('|');
    return all[(state >> 8) % all.length];
  };
  const chance = (of) => pick('1' + '|'.repeat(of - 1)) === '1';
  const sentence = () => {
    const does = chance(5)
      ? pick(IS_DONE)
      : `${chance(4) ? `${pick(HOW)} ` : ''}${pick(DOES)}`;
    return `${pick(SUBJECTS)} ${does}${chance(2) ? `, ${pick(MORE)}` : ''}.`;
  };
  const blocks = [title(name)];
  let count = name.split(' ').length;
  const counted = (text) => {
    count += text.split(' ').length;
    return text;
  };
  for (let i = 0; count < words; i++) {
    if (i % 6 === 0) blocks.push(h(2, counted(pick(SUBJECTS))));
    if (i % 12 === 7) {
      blocks.push(bullets(...[1, 2, 3, 4].map(() => counted(sentence()))));
      continue;
    }
    const text = Array.from({ length: 4 + (i % 4) }, () =>
      counted(sentence())
    ).join(' ');
    const extra = [];
    if (i % 5 === 3)
      extra.push(' ', marked(counted('This matters.'), 'strong'));
    if (i % 9 === 4)
      extra.push(
        ' See ',
        link(counted('the other page'), 'https://example.com/rivers'),
        '.'
      );
    blocks.push(p(text, ...extra));
  }
  return { title: name, content: blocks };
}
