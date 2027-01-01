// An editor that somebody made for themselves with an earlier GT Page, in the form in which that one kept it. This one
// shows what it gets from GT Page, and has a button for everything that an editor can ask of it or do wrong.

/** Runs in the frame of a saved editor. */
function program() {
  // Every saved editor brings its own React. This is as much of it as the frame needs.
  const kept = [];
  const effects = [];
  let slot;
  let draw;
  globalThis.React = {
    createElement: (type, props) => () => type(props),
    useState(first) {
      const here = slot++;
      if (!(here in kept)) kept[here] = first;
      const set = (next) => {
        kept[here] = typeof next === 'function' ? next(kept[here]) : next;
        draw();
      };
      return [kept[here], set];
    },
    useLayoutEffect(effect) {
      const here = slot++;
      if (here in kept) return;
      kept[here] = effect;
      effects.push(effect);
    },
  };
  globalThis.createRoot = (root) => ({
    render(component) {
      draw = () => {
        slot = 0;
        let node = component;
        while (typeof node === 'function') node = node();
        if (!node.isConnected) root.append(node);
        for (const effect of effects.splice(0)) effect();
      };
      draw();
    },
  });

  const element = (name, text = '') => {
    const made = document.createElement(name);
    made.textContent = text;
    return made;
  };
  const sorted = (key, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort())
      : value;
  let props;
  const main = element('main');
  const given = element('dl');
  const said = element('output');
  const say = (value) => {
    said.textContent = JSON.stringify(value, sorted);
  };
  const text = (type, words) => ({
    type,
    content: [{ type: 'text', text: words }],
  });
  const acts = {
    'Change the title': () => props.onChange({ title: 'From the editor' }),
    'Change the text': () =>
      props.onChange({
        content: {
          type: 'doc',
          content: [
            text('title', 'Written by the editor'),
            text('paragraph', 'Nothing of the old text is left.'),
          ],
        },
      }),
    'Send a number as the title': () => props.onChange({ title: 3 }),
    'Send a paragraph as the document': () =>
      props.onChange({ content: text('paragraph', 'Alone.') }),
    'Send something unknown': () =>
      props.onChange({ content: { type: 'doc', content: [{ type: 'map' }] } }),
    'Send a change without a change': () => props.onChange({}),
    'Count fewer sentences as hard': () =>
      props.onSettings({
        ...props.settings,
        target: { hard: 12, veryHard: 16 },
      }),
    'Send broken settings': () => props.onSettings({ target: 'easy' }),
    'Open or close the notes': () => props.onPanel(!props.panel),
    'Make the notes wider': () => props.onWritingWidth(400),
    'Give the notes their own width': () => props.onWritingWidth(null),
    'Send a word as the width': () => props.onWritingWidth('wide'),
    'Color some code': () =>
      props
        .highlightCode([
          { lang: 'js', text: 'const boats = 3; // in the harbor' },
        ])
        .then(say),
    'Color what is no code': () => props.highlightCode('boats').then(say),
    'Run the rules': () =>
      props.runRules('The river is cold. A river is long.').then(say),
    'Run the rules on a number': () => props.runRules(3).then(say),
    Fail: () => {
      throw new Error('The editor broke');
    },
    'Fail a moment later': () => {
      setTimeout(() => Promise.reject(new Error('The editor broke')), 200);
    },
    'Ask another computer': () =>
      fetch('https://example.com/').then(
        () => say('It answered.'),
        ({ name }) => say(name)
      ),
    'Look into the storage': () => {
      try {
        say(Object.keys(localStorage));
      } catch ({ name }) {
        say(name);
      }
    },
    'Open a window': () => say(String(open('https://example.com/'))),
    'Go somewhere else': () => {
      location.href = 'https://example.com/';
    },
  };
  const buttons = element('p');
  for (const [name, act] of Object.entries(acts)) {
    const button = element('button', name);
    button.type = 'button';
    button.onclick = act;
    buttons.append(button, ' ');
  }
  const field = element('textarea');
  field.ariaLabel = 'Notes';
  const picture = element('img');
  picture.src = '/landscape.svg';
  picture.alt = 'A landscape';
  main.append(
    element('h1', 'An editor of my own'),
    given,
    buttons,
    said,
    field,
    picture
  );
  document.addEventListener('gt.page:select-all', () => say('Select all'));

  globalThis.Page = (next) => {
    props = next;
    const shown = { ...props, theme: document.documentElement.dataset.theme };
    given.replaceChildren(
      ...Object.keys(shown)
        .filter((name) => !/function|undefined/.test(typeof shown[name]))
        .sort()
        .flatMap((name) => [
          element('dt', name),
          element('dd', JSON.stringify(shown[name], sorted)),
        ])
    );
    return main;
  };
}

// Editors name the fonts where they were at that time.
const css = `
@font-face {
  font-family: Katagami;
  src: url(https://generaltranslation.com/_next/static/immutable/media/KatagamiText-s.p.0pcx5ymlqbm5x.woff2);
}
body { padding: 20px; font: 16px/1.4 Katagami, monospace; background: #fdf6e3; color: #333; }
[data-theme='dark'] body { background: #16222e; color: #ddd; }
h1 { margin: 0 0 12px; font-size: 24px; }
dl { display: grid; grid-template-columns: 110px 1fr; gap: 2px 12px; margin: 0; }
dd { margin: 0; overflow-wrap: anywhere; }
button { margin: 2px 0; font: inherit; font-size: 13px; }
output { display: block; min-height: 24px; overflow-wrap: anywhere; }
textarea { width: 260px; height: 40px; }
img { width: 90px; height: 40px; object-fit: cover; }`;

/** The saved editor as it is in the storage, with other parts if a scene needs some. */
export const savedEditor = (more = {}) => ({
  id: 'editor-1',
  sources: { 'Page.tsx': 'export default () => null;' },
  js: `(${program})()`,
  css,
  documentVersion: 4,
  ...more,
});

/** What a browser has in its storage that has a saved editor. `before` is the one that it can go back to. */
export const withEditor = (editor = savedEditor(), before) => ({
  raw: { 'gt-page-build': JSON.stringify(editor) },
  session:
    before === undefined
      ? {}
      : {
          'gt-page-previous-build': `${editor.id}\n${JSON.stringify(before)}`,
        },
});
/** Where the saved editor is. */
export const inside = { in: ['frame', 'Custom editor'] };
