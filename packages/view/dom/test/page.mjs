// As much of a browser's page as the renderer uses, for tests that run in Node.
const VOID = new Set(['br', 'hr', 'img', 'input', 'link', 'meta', 'wbr']);
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escape = (text) => text.replace(/[&<>"]/g, (c) => ENTITIES[c]);

class Style extends Map {
  setProperty(name, value) {
    this.set(name, value);
  }
  removeProperty(name) {
    this.delete(name);
  }
}

class Node extends EventTarget {
  children = [];
  parent = null;
  value = '';
  attributes = new Map();
  style = new Style();
  /** How often a node was put somewhere, for tests that count moves. */
  static moves = 0;

  constructor(tag, data) {
    super();
    this.tag = tag;
    this.data = data;
  }
  get localName() {
    return this.tag;
  }
  get firstChild() {
    return this.children[0] ?? null;
  }
  get nextSibling() {
    const all = this.parent?.children ?? [];
    return all[all.indexOf(this) + 1] ?? null;
  }
  get type() {
    return this.attributes.get('type');
  }
  insertBefore(child, before) {
    Node.moves++;
    child.remove();
    const at = before ? this.children.indexOf(before) : this.children.length;
    if (at < 0) throw new Error('The next node is somewhere else');
    this.children.splice(at, 0, child);
    child.parent = this;
  }
  remove() {
    if (!this.parent) return;
    this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
    // A browser says that a field loses the focus in the middle of this.
    this.dispatchEvent(new Event('blur'));
    if (this.contains(document.activeElement)) document.activeElement = null;
  }
  contains(node) {
    while (node && node !== this) node = node.parent;
    return Boolean(node);
  }
  get isConnected() {
    let node = this;
    while (node.parent) node = node.parent;
    return node === document.body;
  }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }
  removeAttribute(name) {
    this.attributes.delete(name);
  }
  set innerHTML(markup) {
    for (const child of this.children.slice()) child.remove();
    if (markup) this.insertBefore(new Node(undefined, { markup }));
  }
  /** The same with everything inside once more. */
  cloneNode() {
    const made = new Node(this.tag, this.data);
    made.attributes = new Map(this.attributes);
    made.style = new Style(this.style);
    for (const child of this.children) made.insertBefore(child.cloneNode());
    return made;
  }
  focus() {
    globalThis.document.activeElement = this;
    this.dispatchEvent(new Event('focus'));
  }
  /** The node as markup. `sorted` leaves out in which order it was given its attributes. */
  html(sorted = false) {
    if (this.tag === undefined)
      return this.data.markup ?? escape(String(this.data));
    const given = [...this.attributes];
    if (this.value) given.push(['value', this.value]);
    if (this.checked) given.push(['checked', '']);
    const style = [...this.style];
    if (sorted) for (const list of [given, style]) list.sort();
    if (style.length)
      given.push(['style', style.map(([k, v]) => `${k}:${v};`).join('')]);
    const attributes = given.map(([k, v]) => ` ${k}="${escape(v)}"`).join('');
    const open = `<${this.tag}${attributes}>`;
    return VOID.has(this.tag)
      ? open
      : `${open}${this.inside(sorted)}</${this.tag}>`;
  }
  inside(sorted = false) {
    return this.children.map((child) => child.html(sorted)).join('');
  }
  /** The element inside whose `id` is this. */
  find(id) {
    if (this.attributes.get('id') === id) return this;
    for (const child of this.children) {
      const found = child.find(id);
      if (found) return found;
    }
  }
}

/** Makes an empty page and gives the element for a program. */
export function openPage() {
  globalThis.window = new Node('window');
  globalThis.document = Object.assign(new Node('document'), {
    createElement: (tag) => new Node(tag),
    createElementNS: (_, tag) => new Node(tag),
    createTextNode: (text) => new Node(undefined, text),
    activeElement: null,
  });
  document.body = new Node('body');
  const root = new Node('div');
  document.body.insertBefore(root);
  return root;
}

/** What waits until the browser paints, by its number. */
const frames = new Map();
let lastFrame = 0;
globalThis.requestAnimationFrame = (run) => {
  frames.set(++lastFrame, run);
  return lastFrame;
};
globalThis.cancelAnimationFrame = (frame) => frames.delete(frame);
/** Paints the page, and lets everything happen that waited for that. */
export async function paint() {
  const waiting = [...frames.values()];
  frames.clear();
  for (const run of waiting) run();
  await new Promise((done) => setTimeout(done, 2));
  return waiting.length;
}

/** An event with these properties. */
export function event(name, properties = {}) {
  return Object.assign(new Event(name, { cancelable: true }), properties);
}

export { Node };
