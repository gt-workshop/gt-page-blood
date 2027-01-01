// The page with a contrast theme of Windows: a few scenes of its own, and those of other groups that show much, once more. Some
// of them have the theme for light pages, and some the one for dark ones. `pnpm compare:native --contrast dark` plays all scenes
// with one.
import { mixed } from '../documents.mjs';
import { scenes as analysis } from './writing-analysis.mjs';
import { scenes as code } from './code.mjs';
import { scenes as comments } from './google-comments.mjs';
import { scenes as commits } from './github-commits.mjs';
import { scenes as components } from './components.mjs';
import { scenes as customRules } from './custom-rules.mjs';
import { scenes as documents } from './google-documents.mjs';
import { scenes as draggingText } from './dragging-text.mjs';
import { scenes as editing } from './google-editing.mjs';
import { scenes as images } from './images.mjs';
import { scenes as links } from './links.mjs';
import { scenes as notes } from './writing-notes.mjs';
import { scenes as pangram } from './pangram-checks.mjs';
import { scenes as project } from './github-project.mjs';
import { scenes as pullRequests } from './github-pull-requests.mjs';
import { scenes as pushing } from './github-pushing.mjs';
import { scenes as repositories } from './github-repositories.mjs';
import { scenes as selecting } from './selecting.mjs';
import { scenes as sidebar } from './sidebar.mjs';
import { scenes as sourceEditor } from './source-editor.mjs';
import { scenes as tabs } from './tabs.mjs';
import { scenes as toolbar } from './toolbar.mjs';
import { scenes as topBar } from './top-bar.mjs';
import { scenes as typing } from './typing.mjs';

export const covers = [
  'editor/mdx.css',
  'editor/page.css',
  'editor/surfaces.css',
  'workspace/spinner.css',
];

const LOOKS = {
  light: { media: { forcedColors: 'active' } },
  dark: {
    theme: 'dark',
    media: { forcedColors: 'active', colorScheme: 'dark' },
  },
};

/** Which scenes of a group come again, by their look. */
const again = (group, scenes, names) =>
  Object.entries(names).flatMap(([look, those]) =>
    those.map((name) => {
      const scene = scenes.find((one) => one.name === name);
      if (!scene) throw new Error(`There is no scene ${group} › ${name}`);
      return { ...scene, ...LOOKS[look], name: `${group}, ${name}` };
    })
  );

export const scenes = [
  {
    name: 'a theme comes and goes',
    stored: { documents: mixed() },
    async play({ select, press, click, prefer, capture }) {
      await select('repaired', 'the plan');
      await prefer({ forcedColors: 'active' });
      await capture('it comes');
      // Behind a dialog Chrome goes on showing what is selected until it draws that again, as it does for another theme.
      // From then on nothing looks selected, even after the dialog has closed. Our window doesn't copy that.
      await press('ArrowRight');
      await click('button', 'Settings');
      await prefer({ forcedColors: 'none' });
      await capture('it goes while a dialog is open');
      await prefer({ forcedColors: 'active', colorScheme: 'dark' });
      await capture('another one comes');
    },
  },
  ...Object.entries(LOOKS).map(([look, more]) => ({
    name: `everything is selected, ${look}`,
    size: [1280, 1500],
    stored: { documents: mixed() },
    async play({ clickText, press, capture }) {
      await clickText('afternoon');
      await press('Mod+a');
      await capture();
    },
    ...more,
  })),
  ...again('code', code, { light: ['colors of several languages'] }),
  ...again('components', components, {
    light: ['callouts of every kind', 'cards'],
    dark: [
      'accordions open and close',
      'within a line',
      'selected with the text around them',
      'in each other',
    ],
  }),
  ...again('custom rules', customRules, {
    light: ['several rules over the same words'],
  }),
  ...again('dragging text', draggingText, { dark: ['to another paragraph'] }),
  ...again('github commits', commits, { light: ['changes in many places'] }),
  ...again('github project', project, {
    light: ['edited files'],
    dark: ['the tree with the keyboard', 'the settings of the repository'],
  }),
  ...again('github pull requests', pullRequests, { light: ['making one'] }),
  ...again('github pushing', pushing, { dark: ['with the keyboard'] }),
  ...again('github repositories', repositories, {
    light: ['choosing from the branches'],
  }),
  ...again('google comments', comments, {
    light: ['comments', 'a comment on a selection'],
    dark: ['from the text to a comment'],
  }),
  ...again('google documents', documents, {
    light: ['everything in a document', 'its menu'],
    dark: ['everything in the dark'],
  }),
  ...again('google editing', editing, {
    light: ['a table'],
    dark: ['someone else writes'],
  }),
  ...again('images', images, {
    light: ['a click selects an image'],
    dark: ['an image moves between paragraphs'],
  }),
  ...again('links', links, {
    light: ['a click shows where a link goes'],
    dark: [
      'a text is selected over links',
      'a link over several lines of a paragraph',
    ],
  }),
  ...again('pangram checks', pangram, {
    dark: ['the pointer over the flagged passage'],
  }),
  ...again('selecting', selecting, {
    light: ['earlier versions', 'changes to a file'],
    dark: ['the question of a dialog'],
  }),
  ...again('sidebar', sidebar, {
    light: ['a document is dragged between two others'],
    dark: ['the arrow keys walk through files and folders'],
  }),
  ...again('source editor', sourceEditor, {
    light: ['source that is not valid'],
  }),
  ...again('tabs', tabs, { light: ['are opened with the keyboard'] }),
  ...again('toolbar', toolbar, {
    light: ['shows what is at the caret'],
    dark: ['every mark on one word', 'the mouse is over its buttons'],
  }),
  ...again('top bar', topBar, { dark: ['the settings'] }),
  ...again('typing', typing, { light: ['an input method writes Japanese'] }),
  ...again('writing analysis', analysis, {
    light: ['who the text is for', 'groups unfold and lead to a passage'],
    dark: ['the limits move with the keyboard', 'the mouse is over its parts'],
  }),
  ...again('writing notes', notes, {
    light: ['one of every kind', 'the mouse is over a note'],
    dark: ['several in one line', 'a passage with several formats and blocks'],
  }),
];
