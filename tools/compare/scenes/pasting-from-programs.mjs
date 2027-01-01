import { bullets, library, p } from '../documents.mjs';
import * as programs from '../programs.mjs';

export const covers = ['src/editor/clipboard.ts', 'src/editor/schema.ts'];

const documents = library({
  title: 'Rivers',
  content: [
    p('The river runs past the old mill.'),
    bullets('Salmon', 'Trout'),
    p(),
  ],
});

/** Pastes the same in a line of its own, within a sentence, in a list, and as an ordinary text. */
const pasted = (name, formats) => ({
  name,
  stored: { documents },
  async play({ clickText, press, paste, capture }) {
    await clickText('Trout');
    await press('Mod+ArrowDown');
    await paste(formats);
    await capture('in an empty line');
    await clickText('past', { side: 'start' });
    await paste(formats);
    await capture('within a sentence');
    await clickText('Salmon', { side: 'end' });
    await paste(formats);
    await capture('in a list');
    await press('Mod+z');
    await paste(formats, { plain: true });
    await capture('without formatting');
  },
});

export const scenes = [
  pasted('Word', programs.word),
  pasted('Excel', programs.excel),
  pasted('Google Sheets', programs.sheets),
  pasted('a cell of Google Sheets', programs.cell),
  pasted('a few words of Google Docs', programs.docsWords),
  pasted('Notion', programs.notion),
  pasted('Apple Notes', programs.notes),
  pasted('Slack', programs.slack),
  pasted('Gmail', programs.gmail),
  pasted('GitHub', programs.github),
  pasted('a line of a code editor', programs.codeLine),
  pasted('Wikipedia', programs.wikipedia),
  pasted('a terminal', programs.terminal),
  pasted('a picture of a website', programs.pictureOfSite),
  pasted('a link of a website', programs.linkOfSite),
  pasted('the address of a browser', programs.addressOfBrowser),
];
