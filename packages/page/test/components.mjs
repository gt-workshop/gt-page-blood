// Runs components of the original in Node with their hooks, and says what they show and what somebody can do there. What a
// browser does with their elements, such as opening a dialog, doesn't happen.
import { React, renderToStaticMarkup } from './original.mjs';

const { Fragment, cloneElement, createElement, isValidElement } = React;
/** Where React looks for the hooks of the component that it runs. */
const inside =
  React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
const PORTAL = Symbol.for('react.portal');

/** What a component gets for an element that it wants to do something with. */
const element = {
  style: { setProperty() {}, removeProperty() {} },
  open: true,
  offsetHeight: 0,
  hasAttribute: () => false,
  toggleAttribute() {},
  querySelector: () => null,
  contains: () => true,
  getBoundingClientRect: () => ({ width: 0, height: 0 }),
  showModal() {},
  close() {},
  focus() {},
};
globalThis.document ??= { body: { nodeType: 1 } };
globalThis.window ??= {
  innerHeight: 0,
  addEventListener() {},
  removeEventListener() {},
};
globalThis.getComputedStyle ??= () => ({});
globalThis.HTMLInputElement ??= class {};

const isSame = (a, b) =>
  !!a && !!b && a.every((one, i) => Object.is(one, b[i]));

/** What is written in a node. */
function textIn(node) {
  if (Array.isArray(node)) return node.map(textIn).join('');
  if (isValidElement(node)) return textIn(node.props.children);
  return typeof node === 'string' ? node : '';
}

export class Components {
  /** The hooks of each component, by where it is. */
  #places = new Map();
  #current;
  /** The places that are there now. What is inside of another comes first. */
  #drawn = [];
  #portals = [];
  #hasChanged = false;
  #isDrawing = false;
  #ids = 0;
  #html;

  /** `first` gives the element that everything else is in. */
  constructor(first) {
    this.first = first;
    this.#draw();
  }
  /** Takes everything away. */
  close() {
    this.first = () => null;
    this.#draw();
  }

  #draw() {
    this.#isDrawing = true;
    this.#html = undefined;
    do {
      this.#hasChanged = false;
      this.#drawn = [];
      this.#portals = [];
      this.given = {};
      this.tree = [this.#run(this.first(), ''), ...this.#portals];
    } while (this.#hasChanged);
    this.#isDrawing = false;
    for (const [name, place] of this.#places) {
      if (this.#drawn.includes(place)) continue;
      this.#places.delete(name);
      for (const cell of place.cells) cell.end?.();
    }
    const due = this.#drawn
      .flatMap(({ cells }) => cells)
      .filter(({ begin }) => begin);
    for (const cell of due) cell.end?.();
    for (const cell of due) {
      const { begin } = cell;
      cell.begin = undefined;
      cell.end = begin();
    }
  }
  /** Draws again. Like React, it does that once after several changes. */
  #change() {
    const isDue = this.#hasChanged;
    this.#hasChanged = true;
    if (!isDue && !this.#isDrawing) setImmediate(() => this.#draw());
  }

  /** Runs the components in a node. Those that aren't plain functions, such as icons, are left to React. */
  #run(node, at) {
    if (Array.isArray(node))
      return createElement(Fragment, null, ...this.#runAll(node, at));
    if (node?.$$typeof === PORTAL) {
      this.#portals.push(this.#run(node.children, `${at}/portal`));
      return null;
    }
    if (!isValidElement(node)) return node;
    const { type, key, props } = node;
    if (typeof type === 'function') {
      const name = `${at}/${type.name}`;
      const place = this.#places.get(name) ?? { cells: [] };
      this.#places.set(name, place);
      this.given[type.name] = props;
      const own = this.#run(this.#call(place, type, props), name);
      this.#drawn.push(place);
      return createElement(Fragment, { key: key ?? undefined }, own);
    }
    if (typeof props.ref === 'function') props.ref(element);
    else if (props.ref) props.ref.current = element;
    if (props.children === undefined) return node;
    const children = [props.children].flat(1);
    return cloneElement(node, undefined, ...this.#runAll(children, at));
  }
  #runAll = (nodes, at) =>
    nodes.map((one, i) => this.#run(one, `${at}/${one?.key ?? i}`));
  #call(place, component, props) {
    const before = inside.H;
    place.at = 0;
    this.#current = place;
    inside.H = this.#hooks;
    try {
      return component(props);
    } finally {
      inside.H = before;
    }
  }

  /** What the next hook of the component has kept. */
  #cell(make = () => ({})) {
    const place = this.#current;
    const at = place.at++;
    return (place.cells[at] ??= make());
  }
  #effect(begin, deps) {
    const cell = this.#cell();
    if (!isSame(deps, cell.deps)) Object.assign(cell, { begin, deps });
  }
  #memo(make, deps) {
    const cell = this.#cell();
    if (!isSame(deps, cell.deps)) Object.assign(cell, { value: make(), deps });
    return cell.value;
  }
  #state(first) {
    const cell = this.#cell(() => ({
      value: typeof first === 'function' ? first() : first,
      set: (next) => {
        const value = typeof next === 'function' ? next(cell.value) : next;
        if (Object.is(value, cell.value)) return;
        cell.value = value;
        this.#change();
      },
    }));
    return [cell.value, cell.set];
  }
  #hooks = {
    useState: (first) => this.#state(first),
    useRef: (first) => this.#cell(() => ({ current: first })),
    useId: () => this.#cell(() => ({ id: `_r${this.#ids++}_` })).id,
    useMemo: (make, deps) => this.#memo(make, deps),
    useCallback: (own, deps) => this.#memo(() => own, deps),
    useEffect: (begin, deps) => this.#effect(begin, deps),
    useLayoutEffect: (begin, deps) => this.#effect(begin, deps),
  };

  html = () =>
    (this.#html ??= renderToStaticMarkup(
      createElement(Fragment, null, ...this.tree)
    ));

  /**
   * The buttons, fields and links in the order of the page, each with what it is called, and with the props of the form and
   * the dialog that it is in.
   */
  controls() {
    const found = [];
    const look = (node, around) => {
      if (Array.isArray(node)) return node.forEach((one) => look(one, around));
      if (!isValidElement(node)) return;
      const { type, props } = node;
      const text = textIn(props.children);
      if (['button', 'input', 'a'].includes(type))
        found.push({
          ...around,
          name: props['aria-label'] ?? (text || around.label),
          props,
        });
      const isAround = ['form', 'dialog'].includes(type);
      const more = isAround ? { [type]: props } : {};
      if (type === 'label') more.label = text;
      look(props.children, { ...around, ...more });
    };
    look(this.tree, {});
    return found;
  }
}

/** What a handler gets that only looks whether something happened to its own element. */
const event = { preventDefault() {}, nativeEvent: {} };

/** Uses a control of the original as a browser does when somebody clicks on it. */
export function click({ props, form }) {
  if (props.disabled) return;
  if (props.type === 'checkbox')
    props.onChange({ target: { checked: !props.checked } });
  else if (props.type === 'radio') {
    if (!props.checked) props.onChange();
  } else if (props.type === 'submit') form.onSubmit(event);
  else props.onClick?.(event);
}
/** Lets somebody press Escape while a control has the focus. */
export function escape({ props, dialog }) {
  if (dialog) dialog.onCancel(event);
  else props.onKeyDown?.({ ...event, key: 'Escape' });
}
