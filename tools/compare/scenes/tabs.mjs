import { code, component, h, library, mdx, p } from '../documents.mjs';

export const covers = [
  'src/editor/MdxControls.tsx',
  'src/editor/mdxTabs.ts',
  'src/editor/mdxProps.ts',
  'src/editor/reveal.ts',
  'src/editor/mdx.css',
];

const guide = (...blocks) =>
  library({ title: 'guide.mdx', importFormat: 'mdx', content: mdx(...blocks) });
const tab = (name, ...blocks) => component('Tab', `value="${name}"`, ...blocks);
const ways = () =>
  guide(
    p('Before them.'),
    component(
      'Tabs',
      'items={["Boat", "Foot", "Train"]}',
      tab('Boat', p('Row.')),
      tab('Foot', p('Walk.'), code('sh', 'walk --fast')),
      tab('Train', p('Sit.'))
    ),
    p('After them.')
  );
const menu = ['button', 'Component actions'];

export const scenes = [
  {
    name: 'are opened with the mouse',
    stored: { documents: ways() },
    async play({ click, hover, capture }) {
      await capture('at rest');
      await hover('tab', 'Foot');
      await capture('the mouse is over one');
      await click('tab', 'Foot');
      await capture('another one');
    },
  },
  {
    name: 'are opened with the keyboard',
    stored: { documents: ways() },
    async play({ click, press, capture }) {
      await click('tab', 'Boat');
      await press('ArrowRight');
      await capture('the next one');
      await press('End');
      await capture('the last one');
      await press('ArrowRight');
      await capture('round to the first');
      await press('ArrowLeft');
      await press('Home');
      await capture('the first one');
    },
  },
  {
    name: 'one is renamed',
    stored: { documents: ways() },
    async play({ click, type, press, capture }) {
      await click('tab', 'Foot', { times: 2 });
      await capture('with a double click');
      await type('On foot');
      await press('Enter');
      await capture('renamed');
      await press('Mod+z');
      await capture('undone');
    },
  },
  {
    name: 'one is renamed with the keyboard',
    stored: { documents: ways() },
    async play({ click, press, type, capture }) {
      await click('tab', 'Boat');
      await press('F2');
      await type('Ship');
      await press('Escape');
      await capture('given up');
      await click('tab', 'Boat');
      await press('F2');
      await type('Ship');
      await press('Enter');
      await capture('renamed');
    },
  },
  {
    name: 'names that are not possible',
    stored: { documents: ways() },
    async play({ click, type, press, capture }) {
      await click('tab', 'Foot', { times: 2 });
      await type('Boat');
      await press('Enter');
      await capture('the name of another tab');
      await press('Mod+a');
      await press('Backspace');
      await press('Enter');
      await capture('no name');
      await type('Bus');
      await press('Enter');
      await capture('a good name');
    },
  },
  {
    name: 'one is added',
    stored: { documents: ways() },
    async play({ click, type, press, capture }) {
      await click('button', 'Add tab');
      await capture('asks for its name');
      await type('Bus');
      await press('Enter');
      await type('Wait.');
      await capture('has a name and a text');
      await click('button', 'Add tab');
      await press('Escape');
      await capture('another one keeps its first name');
    },
  },
  {
    name: 'one is deleted',
    stored: { documents: ways() },
    async play({ click, press, capture }) {
      await click('tab', 'Foot');
      await press('Delete');
      await capture('with the keyboard');
      await press('Mod+z');
      await capture('undone');
      await click(...menu);
      await capture('the menu');
      await click('button', 'Delete tab “Foot”');
      await capture('from the menu');
    },
  },
  {
    name: 'all are deleted',
    stored: { documents: ways() },
    async play({ click, press, capture }) {
      await click('tab', 'Boat');
      await press('Backspace');
      await press('Backspace');
      await press('Backspace');
      await capture('the last one stays');
      await click(...menu);
      await capture('its menu');
      await click('button', 'Delete tab group');
      await capture('the group is gone');
    },
  },
  {
    name: 'the menu of a group',
    stored: { documents: ways() },
    async play({ click, type, press, capture }) {
      await click(...menu);
      await capture('open');
      await click('button', 'Rename tab');
      await type('Ferry');
      await press('Enter');
      await capture('the open tab is renamed');
    },
  },
  {
    name: 'text is written in one',
    stored: { documents: ways() },
    async play({ click, clickText, type, press, capture }) {
      await click('tab', 'Train');
      await clickText('Sit.', { side: 'end' });
      await type(' Or stand.');
      await capture('written');
      await click('tab', 'Boat');
      await press('Mod+z');
      await capture('undo shows where it was');
    },
  },
  {
    name: 'a hidden one opens for a heading and a note',
    stored: {
      documents: guide(
        h(1, 'Guide'),
        component(
          'Tabs',
          '',
          tab('One', p('The first.')),
          tab('Two', h(2, 'In the second'), p('Text.')),
          tab('Three', p('It was very cold.'))
        )
      ),
    },
    async play({ click, clickText, capture }) {
      await clickText('In the second', { within: 'aside' });
      await capture('a heading');
      await click('button', /^Intensifiers “very”/);
      await capture('a note');
    },
  },
  {
    name: 'more than fit beside each other',
    stored: {
      documents: guide(
        component(
          'Tabs',
          '',
          ...Array.from({ length: 16 }, (_, i) =>
            tab(`Chapter ${i + 1}`, p(`Text ${i + 1}.`))
          )
        )
      ),
    },
    async play({ click, press, capture }) {
      await capture('at rest');
      await click('tab', 'Chapter 1');
      await press('End');
      await capture('the last one');
      await press('ArrowLeft', { times: 9 });
      await capture('one in the middle');
    },
  },
  {
    name: 'other names and properties',
    size: [1280, 1000],
    stored: {
      documents: guide(
        component(
          'Tabs',
          '',
          component('TabItem', 'value="a" label="Labels"', p('A label.')),
          component('TabItem', 'value="b" label="Other"', p('Another.'))
        ),
        component(
          'Tabs',
          '',
          component('Tabs.Tab', 'title="Titles"', p('A title.')),
          component('Tabs.Tab', '', p('No title.'))
        ),
        component(
          'Tabs',
          'items={names}',
          component('Tab', '', p('Names that are code.'))
        ),
        component('Tabs', '', p('No tab at all.'))
      ),
    },
    async play({ click, type, press, capture }) {
      await capture('at rest');
      await click('tab', 'Labels', { times: 2 });
      await type('New label');
      await press('Enter');
      await capture('a label changes, its value does not');
      await click('tab', '2', { times: 2 });
      await type('Second');
      await press('Enter');
      await capture('one without a title gets a value');
    },
  },
  {
    name: 'on a phone',
    phone: true,
    stored: { documents: ways() },
    async play({ tap, capture }) {
      await tap('tab', 'Foot');
      await capture('another one');
      await tap(...menu);
      await capture('the menu');
    },
  },
  {
    name: 'dark',
    theme: 'dark',
    stored: { documents: ways() },
  },
];
