// Makes up pages of what the app is made of: elements with names, states and looks that get in each other's way.
import { Chance } from '../../doc/test/random.mjs';

const WORDS = [
  ...['Save', 'Open a file', ' both sides ', 'two\nlines', 'é', '漢字', '1'],
  ...['More…', ' ', '“quoted”', 'a < b'],
];
const PIXEL =
  'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
/** How many elements can be pointed at, and how many names for them there are. */
const NAMES = 12;

/** What the app can say about any element, which mostly means nothing where it stands. */
const SAID = {
  'aria-label': ['Name', ' ', ''],
  'aria-hidden': ['true', 'false'],
  'aria-disabled': ['true', 'false'],
  'aria-expanded': ['true', 'false'],
  'aria-pressed': ['true', 'false', 'mixed'],
  'aria-checked': ['true', 'false', 'mixed'],
  'aria-selected': ['true', 'false'],
  'aria-current': ['true', 'false', 'page'],
  'aria-busy': ['true', 'false'],
  'aria-live': ['polite', 'assertive', 'off'],
  'aria-haspopup': ['true', 'menu', 'listbox', 'dialog', 'false'],
  'aria-invalid': ['true', 'false'],
  'aria-orientation': ['horizontal', 'vertical'],
  'aria-level': ['2', '7'],
  title: ['Title', ''],
  tabindex: ['0', '-1'],
  draggable: ['true'],
  inert: [''],
  hidden: [''],
  onclick: [''],
};
/** What points at other elements. */
const POINTS = [
  ...['aria-labelledby', 'aria-describedby', 'aria-controls'],
  'aria-activedescendant',
];
const LOOKS = [
  ...['display:none', 'display:contents', 'display:inline', 'display:block'],
  ...['display:inline-block', 'display:flex', 'display:inline-flex'],
  ...['visibility:hidden', 'visibility:visible', 'position:absolute'],
  ...['position:relative', 'overflow:hidden;width:20px;height:3px'],
  'white-space:pre-wrap',
];
/** Roles that the app gives to boxes, with what belongs inside of them. */
const ROLES = [
  ...['alert', 'status', 'dialog', 'alertdialog', 'group', 'toolbar'],
  ...['presentation', 'tabpanel', 'separator', 'img', 'button', 'switch'],
  ...['combobox', 'region', 'link', 'heading'],
];
/** Boxes whose parts have a role too. */
const SETS = {
  menu: ['menuitem', 'menuitem', 'separator', 'group'],
  list: ['listitem'],
  listbox: ['option'],
  tablist: ['tab'],
  tree: ['treeitem'],
  radiogroup: ['radio'],
};
const BOXES = [
  ...['div', 'div', 'div', 'section', 'article', 'aside', 'nav', 'main'],
  ...['header', 'footer', 'form', 'fieldset', 'blockquote', 'figure'],
  ...['figcaption', 'p', 'p', 'h1', 'h2', 'h3', 'pre', 'dialog', 'address'],
];
const PIECES = [
  ...['span', 'span', 'span', 'strong', 'em', 'code', 'mark', 'small', 'time'],
  ...['label', 'label', 'a', 'a', 'button', 'button', 'kbd'],
];
const FIELDS = [
  ...['text', 'text', 'search', 'url', 'email', 'checkbox', 'checkbox'],
  ...['radio', 'range'],
];

const escaped = (text) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('"', '&#34;');

/** A page for a number. Its `acts` are what has happened in it, for `act` of chrome.mjs. */
export function madeUp(seed) {
  const chance = new Chance(seed);
  const made = { chance, names: 0, acts: [] };
  const parts = Array.from({ length: 1 + chance.below(4) }, () => box(made, 0));
  const html = `<div>${parts.join('')}</div>`;
  const { names, acts } = made;
  if (names && chance.is(0.6)) acts.push(['focus', chance.below(names)]);
  return { seed, html, acts };
}

/** Writes an element, which may get a name and things that are said about it. */
function element(made, tag, given = {}, inside = '') {
  const { chance: c, acts } = made;
  const all = new Map(Object.entries(given));
  if (c.is(0.4)) {
    const number = made.names++;
    all.set('data-i', `${number}`);
    if (!all.has('id')) all.set('id', `n${number}`);
    if (/^(input|textarea|select)$/.test(tag) && c.is(0.15))
      acts.push(['wrong', number]);
    if (tag === 'dialog' && c.is(0.3)) acts.push(['modal', number]);
    else if (c.is(0.04) && !/^(dialog|svg)$/.test(tag)) {
      all.set('popover', 'manual');
      if (c.is(0.7)) acts.push(['popover', number]);
    }
  }
  while (c.is(0.3)) {
    const name = c.pick(Object.keys(SAID));
    const isOnlyOfHtml = tag === 'svg' && /^(inert|hidden)$/.test(name);
    if (!all.has(name) && !isOnlyOfHtml) all.set(name, c.pick(SAID[name]));
  }
  if (c.is(0.1)) {
    const what = c.pick(POINTS);
    // Only one can be active.
    const many = what === 'aria-activedescendant' ? 1 : 1 + c.below(2);
    const to = Array.from({ length: many }, () => `n${c.below(NAMES)}`);
    all.set(what, [...new Set(to)].join(' '));
  }
  if (c.is(0.18)) all.set('style', c.pick(LOOKS));
  // Chrome doesn't say how something without a box of its own treats spaces.
  if (tag === 'pre' && all.get('style') === 'display:contents')
    all.delete('style');
  // Nobody hides what people can still go to with a key, or what something else has to do with. Chrome reads it all the same.
  const isReached = /<(a|button|input|select|summary|textarea)|tabindex| id=/;
  if (tag === 'select' || isReached.test(inside)) all.delete('aria-hidden');
  // A dialog is never out of reach, and what is hidden needn't be.
  if (tag === 'dialog' || all.has('aria-hidden')) all.delete('inert');
  const words = Array.from(all, ([k, v]) => ` ${k}="${escaped(v)}"`).join('');
  return /^(br|hr|img|input)$/.test(tag)
    ? `<${tag}${words}>`
    : `<${tag}${words}>${inside}</${tag}>`;
}

const words = ({ chance }) => escaped(chance.pick(WORDS));
const several = (made, most, one) =>
  Array.from({ length: made.chance.below(most + 1) }, () => one(made)).join('');

/** What can stand in a line. */
function piece(made, depth) {
  const { chance: c } = made;
  if (depth > 4 || c.is(0.4)) return words(made);
  if (c.is(0.3)) return thing(made);
  const tag = c.pick(PIECES);
  const given = {};
  if (tag === 'a' && c.is(0.8)) given.href = c.pick(['/there', '#n1']);
  if (tag === 'label' && c.is(0.6)) given.for = `n${c.below(NAMES)}`;
  if (tag === 'button' && c.is(0.1)) given.disabled = '';
  if (tag === 'span' && c.is(0.1)) given.role = c.pick(ROLES);
  return element(
    made,
    tag,
    given,
    several(made, 3, () => piece(made, depth + 1))
  );
}

/** What has nothing of ours inside of it. */
function thing(made) {
  const { chance: c } = made;
  const field = {
    ...(c.is(0.2) && { placeholder: c.pick(['Hint', '']) }),
    ...(c.is(0.1) && { disabled: '' }),
    ...(c.is(0.1) && { required: '' }),
    ...(c.is(0.1) && { readonly: '' }),
  };
  switch (
    c.pick([
      'img',
      'svg',
      'input',
      'input',
      'input',
      'textarea',
      'select',
      'br',
      'progress',
    ])
  ) {
    case 'img':
      return element(made, 'img', {
        src: PIXEL,
        ...(c.is(0.7) && { alt: c.pick(['A picture', '', ' ']) }),
      });
    case 'svg':
      return element(
        made,
        'svg',
        c.is(0.5) ? { 'aria-hidden': 'true' } : { role: 'img' },
        '<path d="M0 0h1v1z"></path>'
      );
    case 'input': {
      const type = c.pick(FIELDS);
      const isBox = /^(checkbox|radio)$/.test(type);
      return element(made, 'input', {
        type,
        ...field,
        ...(isBox && c.is(0.5) && { checked: '' }),
        ...(type === 'range' && { min: '0', max: '10', value: '4' }),
        ...(/^(text|search)$/.test(type) && c.is(0.5) && { value: 'held' }),
      });
    }
    case 'textarea':
      return element(made, 'textarea', field, c.is(0.5) ? 'held\nhere' : '');
    case 'select':
      return element(
        made,
        'select',
        {
          ...(c.is(0.1) && { disabled: '' }),
          ...(c.is(0.2) && { required: '' }),
        },
        (c.is(0.2) ? '<option value="">None</option>' : '') +
          ['One', 'Two'].map((text) => `<option>${text}</option>`).join('')
      );
    case 'progress':
      return element(made, 'progress', { max: '4', value: '1' });
    default:
      return '<br>';
  }
}

/** What has lines or other boxes inside of it. */
function box(made, depth) {
  const { chance: c } = made;
  const inside = () =>
    several(made, 3, () =>
      depth < 4 && c.is(0.5) ? box(made, depth + 1) : piece(made, depth + 1)
    );
  const line = () => several(made, 3, () => piece(made, depth + 1));
  const part = (tag, given) => element(made, tag, given, line());
  switch (c.below(10)) {
    case 0:
      return element(
        made,
        c.pick(['ul', 'ol']),
        {},
        several(made, 3, () => element(made, 'li', {}, inside()))
      );
    case 1:
      return element(
        made,
        'dl',
        {},
        several(made, 2, () => part('dt') + part('dd'))
      );
    case 2:
      return element(
        made,
        'details',
        c.is(0.5) ? { open: '' } : {},
        part('summary') + inside()
      );
    case 3: {
      const role = c.pick(Object.keys(SETS));
      return element(
        made,
        'div',
        { role },
        several(made, 4, () =>
          part(c.pick(['div', 'button']), { role: c.pick(SETS[role]) })
        )
      );
    }
    case 4:
      return element(made, 'div', { role: c.pick(ROLES) }, inside());
    default: {
      const tag = c.pick(BOXES);
      const given = tag === 'dialog' && c.is(0.5) ? { open: '' } : {};
      return element(
        made,
        tag,
        given,
        /^(p|h\d)$/.test(tag) ? line() : inside()
      );
    }
  }
}
