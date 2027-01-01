// As much of a browser as React and the original's screens use, for tests that run in Node. Nothing has a size here.
import { matches } from './selectors.mjs';

const SVG = 'http://www.w3.org/2000/svg';
const VOID = new Set(['br', 'hr', 'img', 'input', 'link', 'meta', 'wbr']);
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escape = (text) => text.replace(/[&<>"]/g, (c) => ENTITIES[c]);

export class Event {
  defaultPrevented = false;
  target = null;
  currentTarget = null;
  isTrusted = true;
  constructor(type, { bubbles = false, cancelable = false, ...more } = {}) {
    Object.assign(this, { type, bubbles, cancelable }, more);
  }
  preventDefault() {
    if (this.cancelable) this.defaultPrevented = true;
  }
  stopPropagation() {
    this.cancelBubble = true;
  }
  getModifierState = () => false;
}

/** Anything that hears events. They go from the outside to the one they are for, and back if they bubble. */
class Target {
  #listeners = [];
  addEventListener(type, listener, options) {
    const { capture = options === true, once = false, signal } = options ?? {};
    if (
      !listener ||
      signal?.aborted ||
      this.#listeners.some(
        (own) =>
          own.type === type &&
          own.listener === listener &&
          own.capture === capture
      )
    )
      return;
    this.#listeners.push({ type, listener, capture, once });
    signal?.addEventListener(
      'abort',
      () => this.removeEventListener(type, listener, { capture }),
      { once: true }
    );
  }
  removeEventListener(type, listener, options) {
    const { capture = options === true } = options ?? {};
    this.#listeners = this.#listeners.filter(
      (own) =>
        own.type !== type ||
        own.listener !== listener ||
        own.capture !== capture
    );
  }
  #hear(event, capture) {
    event.currentTarget = this;
    for (const own of this.#listeners.filter(
      (one) => one.type === event.type && one.capture === capture
    )) {
      if (own.once) this.removeEventListener(own.type, own.listener, own);
      own.listener.call(this, event);
    }
  }
  /** Gives the event to everybody, and says whether its usual effect may come. */
  dispatchEvent(event) {
    const outside = [];
    for (let node = this.outside; node; node = node.outside) outside.push(node);
    event.target = this;
    const before = window.event;
    window.event = event;
    for (const node of outside.toReversed())
      if (!event.cancelBubble) node.#hear(event, true);
    for (const capture of [true, false])
      if (!event.cancelBubble) this.#hear(event, capture);
    if (event.bubbles)
      for (const node of outside)
        if (!event.cancelBubble) node.#hear(event, false);
    window.event = before;
    event.currentTarget = null;
    return !event.defaultPrevented;
  }
}

class Node extends Target {
  parentNode = null;
  childNodes = [];
  get outside() {
    return this.parentNode;
  }
  get ownerDocument() {
    return document;
  }
  get parentElement() {
    return this.parentNode?.nodeType === 1 ? this.parentNode : null;
  }
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get lastChild() {
    return this.childNodes.at(-1) ?? null;
  }
  #beside(by) {
    const all = this.parentNode?.childNodes;
    return all?.[all.indexOf(this) + by] ?? null;
  }
  get nextSibling() {
    return this.#beside(1);
  }
  get previousSibling() {
    return this.#beside(-1);
  }
  get isConnected() {
    return document.contains(this);
  }
  contains(other) {
    for (let node = other; node; node = node.parentNode)
      if (node === this) return true;
    return false;
  }
  insertBefore(child, before) {
    child.remove();
    const at = before
      ? this.childNodes.indexOf(before)
      : this.childNodes.length;
    if (at < 0) throw new Error('The next node is somewhere else');
    this.childNodes.splice(at, 0, child);
    child.parentNode = this;
    return child;
  }
  appendChild(child) {
    return this.insertBefore(child, null);
  }
  removeChild(child) {
    if (child.parentNode !== this)
      throw new Error('This node is somewhere else');
    child.remove();
    return child;
  }
  remove() {
    if (!this.parentNode) return;
    this.parentNode.childNodes = this.parentNode.childNodes.filter(
      (node) => node !== this
    );
    this.parentNode = null;
  }
  get textContent() {
    return this.childNodes.map((node) => node.textContent).join('');
  }
  set textContent(text) {
    for (const child of this.childNodes) child.parentNode = null;
    this.childNodes = [];
    if (text) this.appendChild(new Text(text));
  }
  /** All elements below it, in order. */
  *elements() {
    for (const child of this.childNodes) {
      if (child.nodeType !== 1) continue;
      yield child;
      yield* child.elements();
    }
  }
  querySelectorAll(selector) {
    return [...this.elements()].filter((node) => matches(node, selector));
  }
  querySelector(selector) {
    return this.elements().find((node) => matches(node, selector)) ?? null;
  }
}

class Text extends Node {
  nodeType = 3;
  nodeName = '#text';
  constructor(text) {
    super();
    this.nodeValue = text;
  }
  get textContent() {
    return String(this.nodeValue);
  }
  get html() {
    return escape(this.textContent);
  }
}

class Style {
  setProperty(name, value) {
    this[name] = value;
  }
  removeProperty(name) {
    delete this[name];
  }
  get text() {
    const name = (key) =>
      key.startsWith('--')
        ? key
        : key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
    return Object.entries(this)
      .filter(([, value]) => value !== '')
      .map(([key, value]) => `${name(key)}:${value}`)
      .join(';');
  }
}

class Element extends Node {
  nodeType = 1;
  style = new Style();
  #attributes = new Map();
  constructor(tag, namespaceURI = 'http://www.w3.org/1999/xhtml') {
    super();
    Object.assign(this, {
      localName: tag,
      namespaceURI,
      nodeName: namespaceURI === SVG ? tag : tag.toUpperCase(),
    });
  }
  get tagName() {
    return this.nodeName;
  }
  /** HTML has no capital letters in the names of attributes, but React uses some. */
  #named(name) {
    return this.namespaceURI === SVG ? name : name.toLowerCase();
  }
  getAttribute(name) {
    return this.#attributes.get(this.#named(name)) ?? null;
  }
  hasAttribute(name) {
    return this.#attributes.has(this.#named(name));
  }
  setAttribute(name, value) {
    this.#attributes.set(this.#named(name), String(value));
  }
  removeAttribute(name) {
    this.#attributes.delete(this.#named(name));
  }
  toggleAttribute(name, on = !this.hasAttribute(name)) {
    if (on) this.setAttribute(name, '');
    else this.removeAttribute(name);
  }
  get classList() {
    const names = (this.getAttribute('class') ?? '').split(' ');
    return { contains: (name) => names.includes(name) };
  }
  get dataset() {
    return new Proxy(
      {},
      {
        get: (_, name) =>
          this.getAttribute(
            'data-' +
              String(name).replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())
          ) ?? undefined,
      }
    );
  }
  matches(selector) {
    return matches(this, selector);
  }
  closest(selector) {
    for (let node = this; node?.nodeType === 1; node = node.parentNode)
      if (node.matches(selector)) return node;
    return null;
  }
  get canFocus() {
    return (
      this.isConnected &&
      !this.closest('[inert]') &&
      (this.matches(':enabled') ||
        this.hasAttribute('tabindex') ||
        this.matches('a[href], summary, dialog'))
    );
  }
  focus() {
    const before = document.activeElement;
    if (before === this || !this.canFocus) return;
    document.focused = this;
    before.dispatchEvent(new Event('blur'));
    before.dispatchEvent(new Event('focusout', { bubbles: true }));
    this.dispatchEvent(new Event('focus'));
    this.dispatchEvent(new Event('focusin', { bubbles: true }));
  }
  blur() {
    if (document.activeElement === this) document.focused = null;
  }
  click() {
    if (this.matches(':disabled')) return;
    this.dispatchEvent(
      new Event('click', {
        bubbles: true,
        cancelable: true,
        detail: 1,
        button: 0,
      })
    );
  }
  /** How often it was scrolled into view. */
  scrolled = 0;
  scrollIntoView() {
    this.scrolled++;
  }
  getBoundingClientRect() {
    return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
  }
  offsetHeight = 0;
  scrollTop = 0;
  /** The markup that a server would write for what somebody sees now. */
  get html() {
    const style = this.style.text;
    const given = Object.entries({
      ...Object.fromEntries(this.#attributes),
      ...(style && { style }),
      ...this.more(),
    }).filter(([, value]) => value !== undefined);
    const start = `<${this.localName}${given.map(([name, value]) => ` ${name}="${escape(String(value))}"`).join('')}>`;
    return VOID.has(this.localName)
      ? start
      : `${start}${this.childNodes.map((node) => node.html).join('')}</${this.localName}>`;
  }
  /** What the markup says in place of some attributes. */
  more() {
    return {};
  }
}
/** An attribute that is there or not, as a property. */
const flag = (name) => ({
  configurable: true,
  get() {
    return this.hasAttribute(name);
  },
  set(on) {
    this.toggleAttribute(name, !!on);
  },
});
const attribute = (name, usual = '') => ({
  configurable: true,
  get() {
    return this.getAttribute(name) ?? usual;
  },
  set(value) {
    this.setAttribute(name, value);
  },
});
Object.defineProperties(Element.prototype, {
  autofocus: flag('autofocus'),
  disabled: flag('disabled'),
  hidden: flag('hidden'),
  id: attribute('id'),
  className: attribute('class'),
});

/** A field: what is in it isn't an attribute. */
class Field extends Element {
  #value;
  selectionStart = 0;
  selectionEnd = 0;
  get value() {
    return this.#value ?? this.defaultValue;
  }
  set value(text) {
    this.#value = String(text);
  }
  get form() {
    return this.closest('form');
  }
  select() {}
}
Object.defineProperties(Field.prototype, {
  defaultValue: attribute('value'),
  name: attribute('name'),
});
class Input extends Field {
  #checked;
  get checked() {
    return this.#checked ?? this.defaultChecked;
  }
  set checked(on) {
    this.#check(!!on);
  }
  /** What a click does too. React doesn't see it, because it only watches the property. */
  #check(on) {
    this.#checked = on;
    if (on && this.type === 'radio')
      for (const other of this.group)
        if (other !== this) other.#checked = false;
  }
  get group() {
    return [...(this.closest('form') ?? document).elements()].filter(
      (node) => node.type === 'radio' && node.name === this.name
    );
  }
  more() {
    return { checked: this.checked ? '' : undefined };
  }
  click() {
    if (this.matches(':disabled')) return;
    if (this.type === 'radio' || this.type === 'checkbox')
      this.#check(this.type === 'radio' || !this.checked);
    super.click();
  }
}
Object.defineProperties(Input.prototype, {
  defaultChecked: flag('checked'),
  type: attribute('type', 'text'),
});
class TextArea extends Field {
  get defaultValue() {
    return this.textContent;
  }
  set defaultValue(text) {
    this.textContent = text;
  }
}
// React looks for these at the class of the element itself.
for (const [Class, names] of [
  [Input, ['value', 'checked']],
  [TextArea, ['value']],
])
  for (const name of names) {
    const own =
      Object.getOwnPropertyDescriptor(Class.prototype, name) ??
      Object.getOwnPropertyDescriptor(Field.prototype, name);
    Object.defineProperty(Class.prototype, name, {
      ...own,
      configurable: true,
    });
  }

class Button extends Element {
  click() {
    if (this.matches(':disabled')) return;
    const event = new Event('click', {
      bubbles: true,
      cancelable: true,
      detail: 1,
      button: 0,
    });
    if (this.dispatchEvent(event) && this.type === 'submit')
      this.closest('form')?.requestSubmit();
  }
}
Object.defineProperty(Button.prototype, 'type', attribute('type', 'submit'));
class Form extends Element {
  requestSubmit() {
    this.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true })
    );
  }
}
/** A dialog. It gives back the focus when it closes, and says so a moment later. */
class Dialog extends Element {
  isModal = false;
  #before;
  more() {
    return { open: undefined };
  }
  get open() {
    return this.hasAttribute('open');
  }
  showModal() {
    if (this.open) return;
    this.setAttribute('open', '');
    this.isModal = true;
    this.#before = document.activeElement;
    (
      this.querySelector('[autofocus]') ??
      [...this.elements()].find((node) => node.canFocus) ??
      this
    ).focus();
  }
  close() {
    if (!this.open) return;
    this.removeAttribute('open');
    this.isModal = false;
    this.#before?.focus();
    setImmediate(() => this.dispatchEvent(new Event('close')));
  }
}
class Frame extends Element {}

const CLASSES = {
  input: Input,
  textarea: TextArea,
  button: Button,
  form: Form,
  dialog: Dialog,
  iframe: Frame,
};
class Document extends Node {
  nodeType = 9;
  nodeName = '#document';
  hidden = false;
  focused = null;
  /** React looks for this to learn whether fields say that someone typed. */
  oninput = null;
  documentElement = new Element('html');
  body = new Element('body');
  constructor() {
    super();
    this.appendChild(this.documentElement).appendChild(this.body);
  }
  get outside() {
    return window;
  }
  get defaultView() {
    return window;
  }
  get activeElement() {
    return this.focused?.isConnected && !this.focused.matches(':disabled')
      ? this.focused
      : this.body;
  }
  getElementById = (id) =>
    this.elements().find((node) => node.id === id) ?? null;
  createElement = (tag) => new (CLASSES[tag] ?? Element)(tag);
  createElementNS = (space, tag) => new Element(tag, space);
  createTextNode = (text) => new Text(text);
}
class Window extends Target {
  innerWidth = 1440;
  innerHeight = 900;
  location = {
    origin: 'http://localhost',
    pathname: '/',
    search: '',
    hash: '',
  };
  Node = Node;
  Element = Element;
  HTMLElement = Element;
  HTMLInputElement = Input;
  HTMLTextAreaElement = TextArea;
  HTMLButtonElement = Button;
  HTMLDialogElement = Dialog;
  HTMLIFrameElement = Frame;
  matchMedia = () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  });
  getComputedStyle = () => ({ maxHeight: 'none' });
}

export const window = new Window();
export const document = new Document();
window.document = document;
/** Makes it the browser of everything that runs in this test. */
export function install() {
  const {
    Node,
    Element,
    HTMLElement,
    HTMLInputElement,
    HTMLTextAreaElement,
    HTMLButtonElement,
    HTMLDialogElement,
    HTMLIFrameElement,
  } = window;
  const { location, matchMedia, getComputedStyle } = window;
  Object.assign(globalThis, {
    window,
    document,
    location,
    matchMedia,
    getComputedStyle,
  });
  Object.assign(globalThis, {
    Node,
    Element,
    HTMLElement,
    HTMLInputElement,
    HTMLTextAreaElement,
    HTMLButtonElement,
    HTMLDialogElement,
    HTMLIFrameElement,
  });
}
/** Writes into a field, as a person does. */
export function type(field, text) {
  // React keeps an eye on the property of the element, so the one of its class has to be set.
  Object.getOwnPropertyDescriptor(
    field.constructor.prototype,
    'value'
  ).set.call(field, text);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}
/** Presses a key where the focus is. */
export function press(key, more = {}) {
  const event = new Event('keydown', {
    bubbles: true,
    cancelable: true,
    key,
    code: '',
    repeat: false,
    isComposing: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ...more,
  });
  return document.activeElement.dispatchEvent(event);
}
