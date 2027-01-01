import { few } from '../documents.mjs';

export const covers = [
  'src/workspace/WorkspaceShell.tsx',
  'src/workspace/Workspace.tsx',
  'src/workspace/saveStatus.ts',
];

// The outline lists the title too.
const file = ['button', 'Letter to Ada', { in: ['banner'] }];

export const scenes = [
  {
    name: 'the file menu with the mouse',
    stored: { documents: few() },
    async play({ click, press, capture }) {
      await click(...file);
      await capture('open');
      await press('Escape');
      await capture('closed again');
    },
  },
  {
    name: 'the file menu with the keyboard',
    stored: { documents: few() },
    async play({ find, press, capture }) {
      await find(...file).focus();
      await press('ArrowDown');
      await capture('the first row');
      await press('ArrowDown', { times: 2 });
      await capture('the third row');
      await press('End');
      await capture('the last row');
      await press('ArrowDown');
      await capture('round to the first');
    },
  },
  {
    name: 'the library is hidden and shown',
    stored: { documents: few() },
    async play({ click, capture }) {
      await click('button', 'Toggle library');
      await capture('hidden');
      await click('button', 'Toggle library');
      await capture('shown');
    },
  },
  {
    name: 'the suggestions are hidden and shown',
    stored: { documents: few() },
    async play({ click, capture }) {
      await click('button', 'Toggle writing suggestions');
      await capture('hidden');
      await click('button', 'Toggle writing suggestions');
      await capture('shown');
    },
  },
  {
    name: 'a draft is saved while someone types',
    stored: { documents: few() },
    async play({ clickText, type, capture }) {
      await clickText('stayed in.', { side: 'end' });
      await type(' It rained.', { time: 0 });
      await capture('right after the last key');
      await type(' All day.');
      await capture('a second later');
    },
  },
];
