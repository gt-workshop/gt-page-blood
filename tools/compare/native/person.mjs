// What a person does in a scene, in a native window. These are the steps of ../person.mjs as far as they make sense there.
import { NOTHING, pack } from '../clipboard.mjs';
import { HERE } from '../systems.mjs';
import { preferred } from './window.mjs';

const PACE = 1000;
const KEY = 50;
/** How long somebody outside waits for the window, in real time. */
const PATIENCE = 30_000;

/** What the system tells a window, by the numbers of Blood's `ui`. */
export const MOVE = 3;
export const DOWN = 4;
export const UP = 5;
export const SCROLL = 6;
const PRESS = 7;
const TEXT = 8;
export const LEAVE = 12;
export const RETURN = 13;
const MODIFIERS = 14;
const RELEASE = 18;

/** The keys that somebody can hold down. The first number is for the one that shortcuts have here, which scenes call Mod. */
const [SHORTCUT, OTHER] =
  HERE === 'mac' ? ['Meta', 'Control'] : ['Control', 'Meta'];
export const HELD = { Mod: 1, [SHORTCUT]: 1, Shift: 2, Alt: 4, [OTHER]: 8 };
/** Two fingers begin to scroll. In the browser each step of a scene does that anew. */
export const BEGINS = 2 << 16;
/** A key that comes again because it is held down. */
const AGAIN = 16;
const BUTTONS = { left: 0, right: 1, middle: 2 };
const KEYS = {
  Tab: 9,
  Enter: 13,
  Escape: 27,
  Space: 32,
  ' ': 32,
  Backspace: 127,
  ArrowUp: 0xf700,
  ArrowDown: 0xf701,
  ArrowLeft: 0xf702,
  ArrowRight: 0xf703,
  Delete: 0xf728,
  Home: 0xf729,
  End: 0xf72b,
  PageUp: 0xf72c,
  PageDown: 0xf72d,
  ContextMenu: 0xf735,
};
for (let i = 1; i <= 12; i++) KEYS[`F${i}`] = 0xf703 + i;

/** What browsers call the roles that `packages/access` has other names for. */
const ROLES = {
  PopUpButton: 'button',
  ToggleButton: 'button',
  TextField: 'textbox',
  SearchField: 'searchbox',
  ComboboxButton: 'combobox',
  ComboboxGroup: 'combobox',
  Select: 'combobox',
  SelectOption: 'option',
  Choice: 'option',
  Image: 'img',
  Progress: 'progressbar',
  SpinButton: 'spinbutton',
};
const roleOf = (name) => {
  const own = name.split('.').at(-1);
  return ROLES[own] ?? own.toLowerCase();
};
const tidy = (text) => text.replaceAll(/\s+/g, ' ').trim();
/** Whether something has the name that a scene asks for, which can be a pattern. */
const fits = (name, asked) =>
  asked === undefined ||
  (asked instanceof RegExp ? asked.test(name) : tidy(name) === tidy(asked));

/** What another program copies, by the names of browsers: `{ text, html }` and so on, or a text. */
const SHORT = { text: 'text/plain', html: 'text/html' };
const formatsOf = (content) =>
  Object.fromEntries(
    Object.entries(
      typeof content === 'string' ? { text: content } : content
    ).map(([type, text]) => [SHORT[type] ?? type, text])
  );
/** The same as somebody gets it from the clipboard. The one of the window doesn't pack anything by itself. */
function pasted(content) {
  const formats = formatsOf(content);
  const html = formats['text/html'];
  if (html && process.platform === 'win32') formats['text/html'] = pack(html);
  return formats;
}

/**
 * A place for the mouse, in the 16ths of a point that the system counts. The middle of something belongs to its lower half,
 * whatever is lost there. But it stays within its whole number, which is all that most of a page hears.
 */
export function sixteenthsOf({ x, y }) {
  const within = (n, rounded) =>
    Math.min(rounded(n * 16), Math.floor(n) * 16 + 15);
  return [within(x, Math.round), within(y, Math.ceil)];
}

export class NotPlayed extends Error {}

/** What the system says about a key, or about several together such as Mod+b, while others may be `held` already. */
export function pressed(combination, held = 0) {
  const names = combination
    .split(/\+(?=.)/)
    .map((name) => (name === '' ? '+' : name));
  const key = names.pop();
  const mods = names.reduce((all, name) => all | (HELD[name] ?? 0), held);
  if (KEYS[key] !== undefined) return [PRESS, mods, KEYS[key]];
  if ([...key].length > 1)
    throw new NotPlayed(`the key ${key} isn't known natively`);
  if (mods & ~(HELD.Shift | AGAIN))
    return [PRESS, mods, key.toLowerCase().codePointAt(0)];
  const typed = mods & HELD.Shift ? key.toUpperCase() : key;
  return [TEXT, mods, 0, typed.codePointAt(0)];
}

/**
 * `open` opens the window again, with what is stored by then, and at an address if it gets one. `keep` gets what a capture
 * shows. `world` is around it, `size` is that of the window, and `media` is what its system prefers.
 */
export function person({ open, keep, world, size, media }) {
  /** What somebody could paste. Before anybody has copied anything that is what ../play.mjs lets Chrome have. */
  let board = pasted(NOTHING);
  /** Each window has a clipboard of its own, while that of a browser stays when the page is loaded again. */
  const begin = (address) => {
    const opened = open(address);
    // If the window is gone, the next order says so.
    opened.ask({ copy: board }).catch(() => {});
    return opened;
  };
  /** Ends the window, and notes what was copied there. */
  const end = async () => {
    const { copied } = await window.ask({ copied: true });
    if (copied) board = pasted({ text: copied.text, html: copied.html });
    await window.close();
  };
  let window = begin();
  let mouse = { x: -1, y: -1 };
  let held = 0;
  /** Whether somebody is in another program now. */
  let isAway = false;
  /** Other keys that are held down. */
  const down = new Set();

  const pass = (ms) => {
    world.time.now += ms;
    return window.ask({ pass: ms });
  };
  const after = (options) => pass(options?.time ?? PACE);

  async function find(role, name, { in: place, nth = 0 } = {}) {
    const { things } = await window.ask({ things: true });
    const around = new Map(things.map(([node, up]) => [node, up]));
    const isIn = (node, outer) => {
      for (let at = node; at !== undefined; at = around.get(at))
        if (at === outer) return true;
      return false;
    };
    /** All that fit, in their order. What is around them can be any of several things too, unless `nth` says which. */
    const look = ([itsRole, itsName, { in: scope, nth: which } = {}]) => {
      const scopes = scope && look(scope);
      const all = things.filter(
        ([node, , kind, called]) =>
          roleOf(kind) === itsRole &&
          fits(called, itsName) &&
          (!scopes ||
            scopes.some(([outer]) => node !== outer && isIn(node, outer)))
      );
      return which === undefined ? all : all.slice(which, which + 1);
    };
    const [found] = look([role, name, { in: place, nth }]);
    if (!found) throw new Error(`There is no ${role} “${name}” in the window`);
    return { node: found[0], at: found[4] };
  }
  /** The place of something, once all of it can be seen if that is possible. */
  async function reach(role, name, options) {
    const { node } = await find(role, name, options);
    await window.ask({ show: node });
    return (await find(role, name, options)).at;
  }

  /** The place of a text. `side` is start, middle or end, and `within` is a tag or a class with a dot before it. */
  async function word(text, { nth = 0, side = 'middle', within = '' } = {}) {
    const { word: found } = await window.ask({ word: [text, nth, within] });
    if (!found) throw new Error(`There is no text “${text}” in the window`);
    const [[x, y, w, h], last] = found;
    if (side === 'start') return { x: x + 0.5, y: y + h / 2 };
    if (side === 'end')
      return { x: last[0] + last[2] - 0.5, y: last[1] + last[3] / 2 };
    return { x: x + w / 2, y: y + h / 2 };
  }

  /** The middle of the part that is in the window. Playwright clicks there. */
  const middle = (from, length, room) => {
    const [start, end] = [from, from + length].map((n) =>
      Math.min(Math.max(n, 0), room)
    );
    return start < end ? (start + end) / 2 : from + length / 2;
  };
  const center = ([x, y, w, h], at) =>
    at
      ? { x: x + at.x, y: y + at.y }
      : { x: middle(x, w, size[0]), y: middle(y, h, size[1]) };
  const place = async (target) => {
    if (Array.isArray(target))
      return center(await reach(...target), target[2]?.at);
    return 'text' in target ? word(target.text, target) : target;
  };

  /** Whether the mouse is on something that somebody has marked. */
  const isMarked = async () => (await window.ask({ marked: true })).dragged;
  /** Whether the system moves what somebody drags, and not the window. In the app it does so from the beginning. */
  let isCarried = false;
  async function letGo() {
    isCarried = false;
    await window.ask({ ended: true });
  }

  /** `clicks` is how many came one after the other. A Mac counts them, and a browser is told. */
  async function tellMouse(kind, button = 0, clicks = 1) {
    const mods = held | (button << 16) | (kind === DOWN ? clicks << 24 : 0);
    if (!isCarried) return window.post(kind, mods, ...sixteenthsOf(mouse));
    const at = [mouse.x, mouse.y, held];
    await window.ask(kind === UP ? { drop: at } : { over: at });
    if (kind === UP) await letGo();
  }
  async function move(to) {
    mouse = to;
    await tellMouse(MOVE);
  }
  /** Does something while keys are held down, which the window hears of by themselves, before and after that. */
  async function holding(names, act) {
    const before = held;
    for (const name of names ?? []) held |= HELD[name] ?? 0;
    const isHeld = held !== before;
    if (isHeld) await window.post(MODIFIERS, held);
    await act();
    held = before;
    if (isHeld) await window.post(MODIFIERS, held);
  }
  async function press(to, { times = 1, button = 'left', holding: names }) {
    await holding(names, async () => {
      await move(to);
      for (let i = 0; i < times; i++) {
        await tellMouse(DOWN, BUTTONS[button], i + 1);
        await tellMouse(UP, BUTTONS[button]);
      }
    });
  }

  /** Waits for something outside. A browser that comes back from a sign-in wants a page of the app, so that goes on meanwhile. */
  async function meanwhile(doing) {
    let isOver = false;
    const end = () => (isOver = true);
    doing.then(end, end);
    const until = performance.now() + PATIENCE;
    while (!isOver) {
      if (performance.now() > until)
        throw new Error('The window has no answer for the browser');
      await pass(0);
    }
    return doing;
  }
  /** Somebody who does things outside: an account, or the computer. */
  const outsider = (one) =>
    new Proxy(one, {
      get(target, name) {
        const own = target[name];
        if (typeof own !== 'function') return own;
        return (...given) => {
          const result = own.apply(target, given);
          return result instanceof Promise ? meanwhile(result) : result;
        };
      },
      set: (target, name, value) => Reflect.set(target, name, value),
    });

  /** Presses a key, or several together such as Mod+b. `more` is what else is to be said of it. */
  async function strike(combination, more = 0) {
    if (isCarried && combination.endsWith('Escape')) return letGo();
    return window.post(...pressed(combination, held | more));
  }
  const release = (key) =>
    window.post(RELEASE, held, KEYS[key] ?? key.codePointAt(0));
  /** Presses a key and lets it come up again, which is when Space presses a button. */
  async function tap(combination) {
    await strike(combination);
    if (combination === 'Space' || combination === ' ') await release('Space');
  }

  const steps = {
    async click(role, name, options = {}) {
      await press(
        center(await reach(role, name, options), options.at),
        options
      );
      await after(options);
    },
    async clickText(text, options = {}) {
      await press(await word(text, options), options);
      await after(options);
    },
    async clickAt(x, y, options = {}) {
      await press({ x, y }, options);
      await after(options);
    },
    async hover(role, name, options = {}) {
      await move(await place([role, name, options]));
      await after(options);
    },
    async hoverText(text, options = {}) {
      await move(await word(text, options));
      await after(options);
    },
    async move(x, y, options) {
      await move({ x, y });
      await after(options);
    },
    async select(from, to = from, options = {}) {
      const start = await word(from, { ...options, side: 'start' });
      const end = await word(to, { ...options, side: 'end' });
      await move(start);
      await tellMouse(DOWN);
      await move({ x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 });
      await move(end);
      await tellMouse(UP);
      await after(options);
    },
    async drag(from, to, { over = [], drop = true, ...options } = {}) {
      let at = await place(from);
      await move(at);
      const takesText = await isMarked();
      await holding(options.holding, async () => {
        await tellMouse(DOWN);
        // Marked text only comes along after 150 ms.
        if (takesText) {
          await pass(200);
          await move({ x: at.x + 5, y: at.y });
          await pass(KEY);
        }
        for (const target of [...over, to]) {
          const end = await place(target);
          for (let done = 0.25; done <= 1; done += 0.25) {
            await move({
              x: at.x + (end.x - at.x) * done,
              y: at.y + (end.y - at.y) * done,
            });
            if (!isCarried)
              isCarried = !!(await window.ask({ take: true })).dragged;
            await pass(KEY);
          }
          at = end;
        }
        if (drop) await tellMouse(UP);
      });
      await after(options);
    },
    async dragIn(content, to, { drop = true, ...options } = {}) {
      const { x, y } = await place(to);
      await window.ask({ over: [x, y] });
      await pass(KEY);
      if (drop) await window.ask({ drop: [x, y], clip: formatsOf(content) });
      await after(options);
    },
    async drop(options) {
      await tellMouse(UP);
      await after(options);
    },
    async press(combination, options = {}) {
      for (let i = 0; i < (options.times ?? 1); i++) {
        if (i) await pass(KEY);
        await tap(combination);
      }
      await after(options);
    },
    async keyDown(key) {
      const mod = HELD[key];
      if (mod) return window.post(MODIFIERS, (held |= mod));
      await strike(key, down.has(key) ? AGAIN : 0);
      down.add(key);
    },
    async keyUp(key) {
      const mod = HELD[key];
      if (mod) return window.post(MODIFIERS, (held &= ~mod));
      down.delete(key);
      await release(key);
    },
    async type(text, options = {}) {
      for (const character of text) {
        await tap(character === '\n' ? 'Enter' : character);
        await pass(KEY);
      }
      await after(options);
    },
    async compose(...texts) {
      const last = texts.pop();
      await steps.beginToCompose(...texts);
      await window.ask({ compose: [last, true] });
      await after();
    },
    async beginToCompose(...texts) {
      for (const text of texts) {
        await window.ask({ compose: [text, false] });
        await pass(KEY);
      }
    },
    async walk(times, { back = false, ...options } = {}) {
      for (let i = 0; i < times; i++) {
        await strike(back ? 'Shift+Tab' : 'Tab');
        await pass(KEY);
      }
      await after(options);
    },
    async write(role, name, text, options = {}) {
      await press(center(await reach(role, name, options)), {});
      await strike('Mod+a');
      await steps.type(text, options);
    },
    async paste(content, options = {}) {
      if (content) {
        board = pasted(content);
        await window.ask({ copy: board });
      }
      await strike(options.plain ? 'Mod+Shift+v' : 'Mod+v');
      await after(options);
    },
    async choose(role, name, option, options = {}) {
      await press(center(await reach(role, name, options)), {});
      await press(center(await reach('option', option)), {});
      await after(options);
    },
    async scroll(target, by, options = {}) {
      await move(await place(target));
      await window.post(SCROLL, BEGINS, 0, -by * 16);
      await after(options);
    },
    async resize(width, height, options) {
      size = [width, height];
      await window.ask({ size: [width, height] });
      await after(options);
    },
    /** Changes what the system prefers, such as `{ forcedColors: 'active' }`. */
    async prefer(settings, options) {
      await window.ask(preferred(Object.assign(media, settings)));
      await after(options);
    },
    /** Scrolls elements so far, see ./random.mjs. */
    async scrollTo(elements) {
      // The window only guesses how high blocks are that nobody has seen yet, so that a place far down is another one there. Who
      // has seen everything above it comes to the same place as in a browser.
      for (let y = 0; y < Math.max(...elements.map((to) => to[3])); y += 500)
        await window.ask({
          scroll: elements.map(([name, i, left, top]) => [
            name,
            i,
            left,
            Math.min(top, y),
          ]),
        });
      await window.ask({ scroll: elements });
    },
    wait: (ms) => pass(ms),
    /** The window lets films run to their end after each step. */
    watch: (options) => after(options),
    async sleep(ms, options) {
      world.time.now += ms;
      await window.ask({ sleep: ms });
      await after(options);
    },
    async tell(kind, value, options) {
      if (kind === 'added') world.add(value);
      else await window.ask({ tell: [kind, value] });
      await after(options);
    },
    async connect(isOn, options) {
      world.outside.isOffline = !isOn;
      if (isOn) await window.ask({ tell: ['online'] });
      await after(options);
    },
    async see(role, name, options = {}) {
      await find(role, name, options);
    },
    find: (...wanted) => ({
      async focus() {
        const { node } = await find(...wanted);
        await window.ask({ focus: node });
      },
      /** Everything in a field makes way for a text, without a key for each letter. */
      async fill(text) {
        await this.focus();
        await strike('Mod+a');
        await window.ask({ compose: [text, true] });
      },
      async boundingBox() {
        const [x, y, width, height] = (await find(...wanted)).at;
        return { x, y, width, height };
      },
    }),
    async goAway(options) {
      await window.post(LEAVE);
      isAway = true;
      await after(options);
    },
    async comeBack(options) {
      if (!isAway) await window.post(LEAVE);
      await window.post(RETURN);
      isAway = false;
      await after(options);
    },
    async restart(options) {
      await end();
      world.computer.start();
      window = begin();
      await after(options);
    },
    /** The app only has one other address, which is its safe mode. */
    async go(address, options) {
      await end();
      window = begin(address);
      await after(options);
    },
    bring: (...files) => world.bring(files),
    hold: (address) => world.outside.hold(address),
    async release(address, options) {
      world.outside.release(address, options);
      await after(options);
    },
    answer: (address, answer) => world.outside.change(address, answer),
    /** The browser asks for the page, but nobody sees it or does anything there. */
    async visit(address, act) {
      if (act) throw new NotPlayed('The page in the browser isn’t played');
      await meanwhile(world.computer.browse(address));
      await after();
    },
    host: outsider(world.computer),
    ...Object.fromEntries(
      Object.entries(world.accounts).map(([name, one]) => [name, outsider(one)])
    ),
    async capture(name) {
      await keep(name, window);
    },
    close: () => window.close(),
  };
  steps.reload = steps.restart;
  return new Proxy(steps, {
    get: (target, name) =>
      name in target || typeof name === 'symbol'
        ? target[name]
        : unplayed(name),
  });
}

/** Something that only a page has. Scenes take all that they might need at once, so only using it is a mistake. */
function unplayed(name) {
  const fail = () => {
    throw new NotPlayed(`“${name}” isn't played natively`);
  };
  return new Proxy(fail, { get: () => fail });
}
