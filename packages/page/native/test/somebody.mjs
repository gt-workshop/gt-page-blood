// Somebody who does anything with GT Page, as chance says. What they do are orders for a window that nobody sees:
// packages/page/native/trial/player.blood says what each of them means.
import { library, picture } from '../../../../tools/compare/documents.mjs';
import {
  BEGINS,
  DOWN,
  HELD,
  LEAVE,
  MOVE,
  pressed,
  RETURN,
  SCROLL,
  sixteenthsOf,
  UP,
} from '../../../../tools/compare/native/person.mjs';
import { repo, AT as GITHUB } from '../../../../tools/compare/app/github.mjs';
import { AT as OPENAI } from '../../../../tools/compare/app/openai.mjs';
import { AT as PANGRAM } from '../../../../tools/compare/app/pangram.mjs';
import { randomKey } from '../../../doc/native/test/keys.mjs';
import { randomDocument } from '../../../doc/test/random.mjs';

/** One of them is large, so that it is painted beside the window, and one isn't there. */
const PICTURES = [picture(40, 30), picture(900, 600), 'gone.png'];
/** Most random texts are short. These need more than one line, have signs of several bytes, and the writing checks note them. */
const SENTENCES = [
  ' The river — “very cold”, they said — was crossed by Zoë and Noël while the others waited at the café for somebody.',
  ' “Never” was written in 漢字 and with 😀 by somebody who wanted to say it in all of the ways that they knew of.',
];

/** The accounts that somebody can have. Each service can be slow, see `slow`. */
const ACCOUNTS = {
  app: {},
  github: {
    repos: [
      repo(
        'ada/manual',
        {
          'README.md': '# A\n\n- b\n',
          'docs/b.mdx': '# B\n\n<Note>c</Note>\n',
        },
        { branches: { topic: { 'README.md': '# C\n' } } }
      ),
    ],
  },
  pangram: { finds: { [SENTENCES[0].trim()]: 0.95 }, kept: {} },
  chatgpt: { fixes: [], kept: {} },
};
export const randomAccounts = (c) => ({
  ...ACCOUNTS,
  holds: c.is(0.5) ? [c.pick(SERVICES)] : [],
});
const SERVICES = [
  ...[GITHUB.code, GITHUB.token, GITHUB.api, GITHUB.repos],
  ...[PANGRAM.check, OPENAI.models, OPENAI.fixes],
];

/** Two documents, which somebody has in their library. */
export const randomLibrary = (c) =>
  library({ content: randomContent(c) }, { content: randomContent(c) });
function randomContent(c) {
  const change = (node) => {
    if (node.type === 'image') node.attrs.src = c.pick(PICTURES);
    if (node.type === 'text' && c.is(0.5)) node.text += c.pick(SENTENCES);
    node.content?.forEach(change);
  };
  const parts = Array.from({ length: c.pick([1, 1, 2, 4, 9]) }, () =>
    randomDocument(c).toJSON()
  );
  parts.forEach(change);
  return { ...parts[0], content: parts.flatMap(({ content }) => content) };
}

/** What the mouse can press, by the ends of the names that `packages/access` has for it. */
const PRESSABLE =
  /(Button|Link|Field|Combobox|Select|Option|Choice|Item|Tab|Separator|Checkbox|Radio|Switch|Image)$/;

const post = (kind, mods = 0, a = 0, b = 0) => ({ post: [kind, mods, a, b] });
const press = (key) => post(...pressed(key));
const point = (kind, at, mods) => post(kind, mods, ...sixteenthsOf(at));
const wait = (c) => ({ pass: c.pick([0, 0, 20, 200, 700]) });

/** Presses a button of the mouse at a place, once or more often. The last time it stays down. */
function* hold(at, held = 0, times = 1, button = 0) {
  const mods = held | (button << 16);
  yield point(MOVE, at, held);
  for (let i = 1; i <= times; i++) {
    if (i > 1) yield point(UP, at, mods);
    yield point(DOWN, at, mods | (i << 24));
  }
}

/** What can happen while somebody holds the button of the mouse. */
const MEANWHILE = [
  ...['move', 'edit', 'write', 'compose', 'paste', 'scroll', 'wait', 'menu'],
  ...['middle', 'leave', 'resize', 'zoom', 'set', 'open', 'bar', 'focus'],
  'slow',
];

/**
 * Moves the mouse to so many other places with its button down, and lets go. Something comes along if the mouse doesn't jump
 * at first, and mostly the system takes it over, as in the app.
 */
function* drag(c, scene, at, held, places) {
  const { somewhere } = scene;
  const isApp = c.is(0.8);
  let isTaken = false;
  for (let i = 0; i < places; i++) {
    yield wait(c);
    if (c.is(0.3)) yield* DEEDS[c.pick(MEANWHILE)](c, scene);
    const near = { x: at.x + 4, y: at.y + 1 };
    at = somewhere();
    for (const { x, y } of c.is(0.8) ? [near, at] : [at]) {
      if (isTaken) yield { over: [x, y, held] };
      else {
        yield point(MOVE, { x, y }, held);
        isTaken = isApp && Boolean((yield { take: true }).dragged);
      }
    }
  }
  yield wait(c);
  if (c.is(0.2)) yield* DEEDS[c.pick(MEANWHILE)](c, scene);
  if (isTaken) {
    if (c.is(0.8)) yield { drop: [at.x, at.y, held] };
    yield { ended: true };
  } else if (c.is(0.95)) yield point(UP, at, held);
  // Once in a while nobody tells the window that the button came up.
}

const EDITS = [
  ...['z', 'z', 'Shift+z', 'c', 'x', 'v', 'v', 'Shift+v', 'a', 'k', 'i'],
  ...['Shift+x', 'Alt+1', 'Alt+c', 'Alt+0', 'Shift+7', 'Shift+8', 'Backspace'],
].map((key) => `Mod+${key}`);
/** Mark more than what is marked already. */
const MORE = ['Mod+a', 'Shift+ArrowDown', 'Shift+ArrowUp', 'Shift+PageDown'];
const OTHERS = ['Tab', 'Shift+Tab', 'Enter', 'Escape', 'Alt+ArrowUp'];
const WORDS = [
  ...['x', 'the ', ' ', '.', 'ä', '漢', '😀', 'https://gt.page '],
  ...['- ', '1. ', '# ', '> ', '```', '---', '**b**', '`c`'],
  ...['<Note>', '$x$', '| a |'],
];
const UNFINISHED = ['に', 'にほん', '´', 'é', ''];
/** What other programs copy, or let somebody drag. */
const FOREIGN = [
  { 'text/plain': 'one\r\n\r\ntwo\n' },
  { 'text/plain': '# Title\n\n- **one**\n- 漢字' },
  { 'text/html': '<td>a</td>one<ul><li>two<ul><li>漢字</li></ul></li></ul>' },
  { 'text/html': `<h1>A</h1><img src="${PICTURES[0]}"><pre>b\n  c</pre><hr>` },
  { picture: PICTURES[0] },
  { picture: PICTURES[0], files: true },
  { 'text/plain': '/a/b.md', files: true },
  {},
];
const SETTINGS = [
  ...[{ contrast: 'dark' }, { contrast: 'none' }],
  ...[{ still: true }, { still: false }],
];

/** The steps of the app's menu that makes everything larger or smaller. */
const ZOOMS = [-4, -2, -1, 0, 0, 1, 2, 4].map((step) => 1.2 ** (step / 2));
const MODIFIERS = 14;
const RELEASE = 18;
const SPACE = 32;

/** What leads to a dialog, or to more that a service knows. */
const LEADS =
  /GitHub|ChatGPT|Pangram|Settings|history|Open|file|Repos|folder|MDX|Link|image|Retry|Fix/i;

/** Something in the window that the mouse can press, or nothing. */
function* something(c) {
  const { things } = yield { things: true };
  const all = things.filter(
    ([, , role, , [, , w, h]]) => PRESSABLE.test(role) && w > 1 && h > 1
  );
  const leads = all.filter(([, , , name]) => LEADS.test(name));
  const there = leads.length && c.is(0.4) ? leads : all;
  if (!there.length) return undefined;
  const [node, , , , [x, y, w, h]] = c.pick(there);
  return { node, at: { x: x + w / 2, y: y + h / 2 } };
}

/**
 * What somebody can do: one order after the other, and for each they get back what the window says. In a scene, `somewhere`
 * gives a point in or near the document, `size` is that of the window, and `ids` are those of the documents.
 */
const DEEDS = {
  *move(c) {
    yield press(randomKey(c));
  },
  *edit(c) {
    yield press(c.pick([...EDITS, ...OTHERS]));
  },
  *write(c) {
    for (const sign of c.pick(WORDS)) yield press(sign);
  },
  /** Clicks or drags something, maybe with a key held down. */
  *mouse(c, scene) {
    const at = scene.somewhere();
    const held = c.pick([0, 0, 0, 0, HELD.Shift, HELD.Alt, HELD.Mod]);
    yield* hold(at, held, c.pick([1, 1, 1, 1, 2, 2, 3]));
    yield* drag(c, scene, at, held, c.pick([0, 0, 1, 2, 3]));
  },
  /** Marks something, and drags that. It only comes along after the button was down for a moment. */
  *carry(c, scene) {
    let at;
    for (let i = 0; i < 8; i++) {
      at = scene.somewhere();
      yield* hold(at, 0, c.pick([2, 3]));
      yield point(UP, at);
      if ((yield { marked: true }).dragged) break;
    }
    if (c.is(0.6)) yield press(c.pick(MORE));
    yield* hold(at);
    yield { pass: 200 };
    yield* drag(c, scene, at, c.pick([0, 0, HELD.Alt]), c.pick([1, 2]));
  },
  /** Drags something else, such as a document of the library or the edge beside it. */
  *haul(c, scene) {
    const found = yield* something(c);
    if (!found) return;
    yield* hold(found.at);
    yield { pass: 200 };
    yield* drag(c, scene, found.at, 0, c.pick([1, 2, 3]));
  },
  /** Presses something with the mouse or with a key, and mostly leaves what it opens soon. */
  *press(c) {
    const found = yield* something(c);
    if (!found) return;
    if (c.is(0.7)) {
      yield* hold(found.at);
      yield point(UP, found.at);
    } else {
      yield { focus: found.node };
      yield press(c.pick(['Enter', 'Space', 'ArrowDown', 'ArrowRight']));
      yield post(RELEASE, 0, SPACE);
    }
    yield wait(c);
    if (c.is(0.4)) yield press('Escape');
  },
  /** One of the services is slow from now on, or answers all that it was asked. In the browser, somebody signs in with GitHub. */
  *slow(c) {
    yield {
      world: [
        c.pick(['hold', 'release', 'release', 'allow']),
        c.pick(SERVICES),
      ],
    };
    yield wait(c);
  },
  /** Lets a screen reader ask about things, which can be gone by then, and do something with them. */
  *ask(c, scene) {
    const { heard } = yield { heard: true };
    if (!heard?.length) return;
    const items = Array.from({ length: 4 }, () => c.pick(heard)[0]);
    const numbers = () =>
      Array.from({ length: c.pick([1, 2, 3, 6]) }, () =>
        c.pick([c.below(3), c.below(80), c.pick(items), c.below(900)])
      );
    const ask = (what, item, name = '', given = [], words = '') => ({
      asked: [what, item, name, given, words],
    });
    if (c.is(0.5)) yield* DEEDS[c.pick(MEANWHILE)](c, scene);
    for (const item of items) {
      const kind = c.pick(['Names', 'Questions', 'Questions', 'Acts']);
      const { asked: names } = yield ask(kind, item);
      if (!names?.length) continue;
      const name = c.pick(names);
      if (kind === 'Acts') yield ask('Act', item, name);
      else if (kind === 'Questions') yield ask('Answer', item, name, numbers());
      else if (c.is(0.5)) yield ask('Get', item, name);
      else yield ask('Set', item, name, numbers(), c.pick(WORDS));
    }
    yield ask('Hit', 0, '', [c.below(scene.size[0]), c.below(scene.size[1])]);
    yield ask('Focus', 0);
  },
  /** Puts the focus on something. */
  *focus(c) {
    const found = yield* something(c);
    if (found) yield { focus: found.node };
  },
  /** Presses the button in the middle, and mostly lets go of it after a moment. */
  *middle(c, { somewhere }) {
    const at = somewhere();
    yield* hold(at, 0, 1, 2);
    yield wait(c);
    if (c.is(0.5)) yield point(MOVE, somewhere());
    yield wait(c);
    if (c.is(0.9)) yield point(UP, at, 2 << 16);
  },
  /** Makes everything larger or smaller. */
  *zoom(c) {
    yield { zoom: c.pick(ZOOMS) };
  },
  /** Opens another document, or a new one. */
  *open(c, { ids }) {
    yield c.pick([
      ...ids.map((id) => ({ open: id })),
      { tell: ['menu', { type: 'new' }] },
      { tell: ['menu', { type: 'import', name: 'a.md', text: '# A\n\n- b' }] },
    ]);
  },
  /** Uses the menus above the page, which begin with Alt alone. */
  *bar(c) {
    yield { bar: c.is(0.8) };
    yield post(MODIFIERS, HELD.Alt);
    yield post(MODIFIERS);
    for (let i = c.below(4); i > 0; i--)
      yield press(c.pick(['ArrowDown', 'ArrowRight', 'ArrowUp', 'Enter', 'e']));
    if (c.is(0.7)) yield press('Escape');
  },
  /** Presses the right button. */
  *menu(c, { somewhere }) {
    const at = somewhere();
    yield* hold(at, 0, 1, 1);
    yield point(UP, at, 1 << 16);
  },
  /** Presses anything in the window, and mostly closes what has opened. */
  *anywhere(c, { size: [width, height] }) {
    const at = { x: c.below(width), y: c.below(height) };
    yield* hold(at);
    yield point(UP, at);
    if (c.is(0.3)) return;
    yield { pass: 200 };
    yield press('Escape');
  },
  *compose(c) {
    yield { compose: [c.pick(UNFINISHED), c.is(0.35)] };
  },
  /** Pastes something from another program. */
  *paste(c) {
    yield { copy: c.pick(FOREIGN) };
    yield press('Mod+v');
  },
  /** Drags something in from another program, and mostly drops it. */
  *bring(c, { somewhere }) {
    for (const { x, y } of [somewhere(), somewhere()]) {
      yield { over: [x, y] };
      yield wait(c);
    }
    const { x, y } = somewhere();
    yield c.is(0.8) ? { drop: [x, y], clip: c.pick(FOREIGN) } : { ended: true };
  },
  /** Goes to another program, and mostly comes back. */
  *leave(c) {
    yield post(LEAVE);
    yield { pass: c.pick([0, 300, 2000]) };
    if (c.is(0.8)) yield post(RETURN);
  },
  *scroll(c, { somewhere }) {
    yield point(MOVE, somewhere());
    yield post(SCROLL, BEGINS, 0, c.pick([-900, -200, -40, 40, 200, 900]) * 16);
  },
  *resize(c) {
    yield { size: [420 + c.below(900), 360 + c.below(700)] };
  },
  /** Changes something in the system's settings. */
  *set(c) {
    yield c.pick(SETTINGS);
  },
  *wait(c) {
    yield { pass: c.pick([30, 200, 600, 1500, 5000]) };
  },
};
const OFTEN = {
  move: 4,
  edit: 3,
  write: 2,
  mouse: 4,
  anywhere: 2,
  scroll: 2,
  resize: 2,
  press: 6,
  haul: 2,
  slow: 2,
  ask: 2,
};
const ALL = Object.keys(DEEDS).flatMap((name) =>
  new Array(OFTEN[name] ?? 1).fill(name)
);

/** What somebody does next. `size` is that of the window, `ids` are its documents, and `paper` is where the open one is. */
export function randomStep(c, size, ids, [left, , width] = [0, 0, 700, 400]) {
  // Below the bars, and sometimes a little beside the page or below the window.
  const somewhere = () => ({
    x: left - 80 + c.below(width + 160),
    y: 110 + c.below(size[1] - 60),
  });
  const name = c.pick(ALL);
  return { name, orders: DEEDS[name](c, { somewhere, size, ids }) };
}
