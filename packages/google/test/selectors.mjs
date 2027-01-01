// The selectors of CSS that the original's screens look for, for `browser.mjs`.

const PART =
  /^(?:(\*|[\w-]+)|\.([\w-]+)|#([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]|:(not|is|has)\(|:([\w-]+))/;
const DISABLED = new Set(['button', 'input', 'select', 'textarea']);
/** What an element can be besides its name and attributes. */
const STATES = {
  enabled: (node) =>
    DISABLED.has(node.localName) && !node.hasAttribute('disabled'),
  disabled: (node) =>
    DISABLED.has(node.localName) && node.hasAttribute('disabled'),
  checked: (node) => !!node.checked,
  modal: (node) => !!node.isModal,
  'focus-within': (node) => node.contains(node.ownerDocument.activeElement),
  focus: (node) => node.ownerDocument.activeElement === node,
};
const known = new Map();

/** Reads selectors with commas between them, up to the end or a closing bracket. */
function readList(text) {
  const all = [];
  let steps = [[]];
  let rest = text.trim();
  for (;;) {
    const end = rest.match(/^\s*(,|\)|$)/);
    if (end) {
      all.push(steps);
      steps = [[]];
      rest = rest.slice(end[0].length).trimStart();
      if (end[1] !== ',') return [all, rest];
      continue;
    }
    const between = rest.match(/^\s*(>)?\s*/);
    if (between[0]) {
      steps.push([]);
      steps.at(-1).isChild = !!between[1];
      rest = rest.slice(between[0].length);
    }
    const found = rest.match(PART);
    if (!found)
      throw new Error(`Nobody has read this selector before: ${text}`);
    rest = rest.slice(found[0].length);
    const [, tag, name, id, attribute, value, list, state] = found;
    if (list) {
      const [inner, after] = readList(rest);
      // What comes right after the bracket belongs to the same element.
      rest = after;
      const isOne = (node) => inner.some((one) => fits(node, one));
      steps
        .at(-1)
        .push((node) =>
          list === 'has'
            ? node.elements().some(isOne)
            : isOne(node) === (list === 'is')
        );
    } else if (tag)
      steps.at(-1).push((node) => tag === '*' || node.localName === tag);
    else if (name) steps.at(-1).push((node) => node.classList.contains(name));
    else if (id) steps.at(-1).push((node) => node.getAttribute('id') === id);
    else if (attribute)
      steps
        .at(-1)
        .push(
          (node) =>
            node.hasAttribute(attribute) &&
            (value === undefined || node.getAttribute(attribute) === value)
        );
    else if (STATES[state]) steps.at(-1).push(STATES[state]);
    else throw new Error(`Nobody has asked for :${state} before`);
  }
}
function fits(node, steps) {
  const step = steps.at(-1);
  if (!step.every((test) => test(node))) return false;
  if (steps.length === 1) return true;
  const before = steps.slice(0, -1);
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    if (fits(parent, before)) return true;
    if (step.isChild) return false;
  }
  return false;
}
/** Whether an element is one of those that the selector means. */
export function matches(node, selector) {
  if (!known.has(selector)) known.set(selector, readList(selector)[0]);
  return known.get(selector).some((steps) => fits(node, steps));
}
