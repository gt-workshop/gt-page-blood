// Documents as Google Docs has them, made up as for the comparison of the whole app, and read by the original.
import { readGoogleDocument } from '../../../../../apps/page/src/library/googleRead.ts';
import { AT, Google } from '../../../../../tools/compare/google.mjs';
import { googleScene } from '../../../../../tools/compare/random-google.mjs';
import { Dice } from '../../../../../tools/compare/random.mjs';

/** The picture in them, and the address at which Chrome gets one of its size here. See `photo` in chrome.mjs. */
const PHOTO = 'https://lh3.googleusercontent.com/boat';
const SHOWN = 'https://x.googleusercontent.com/160x80';

/**
 * One for a seed, and how a window shows it. It takes the place of a document that was there `before`, as in the app, where
 * somebody opens it by its link.
 */
export function googleDocument(seed) {
  const { google, theme } = googleScene(seed);
  const answer = new Google(google).sites[AT.docs]({
    headers: { authorization: 'Bearer test-token' },
    url: new URL(`/v1/documents/${google.files[0].id}`, AT.docs),
  });
  const source = JSON.parse(answer.text.replaceAll(PHOTO, SHOWN));
  const dice = new Dice(seed);
  return {
    doc: readGoogleDocument(source).tabs[0].content,
    before: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Dear Ada,' }] },
      ],
    },
    width: dice.one([1280, 1000, 500 + dice.upTo(400)]),
    height: 800,
    dark: theme === 'dark',
  };
}
