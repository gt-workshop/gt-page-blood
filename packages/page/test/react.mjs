// Runs React components of the original without a browser: what they show, what their buttons do and what becomes of them
// over time. Nothing is measured here and nothing has the focus, so the effects that only do that (`useLayoutEffect`) are
// left out, and whoever asks for an element gets one that takes everything and says nothing. A test that brings elements of
// its own can run some of these effects.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { SOURCE } from './original.mjs';

// People get this build of React too, and it's quicker than the one for development.
process.env.NODE_ENV = 'production';
const require = createRequire(join(SOURCE, 'main.tsx'));
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
/** Where React looks for the hooks of the component that it runs. */
const running =
  React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
const PORTAL = Symbol.for('react.portal');
const MEMO = Symbol.for('react.memo');
const FORWARD = Symbol.for('react.forward_ref');
const CONTEXT = Symbol.for('react.context');

export const element = React.createElement;

const nothing = new Proxy(() => {}, {
  get: (_, name) => (name === Symbol.toPrimitive ? () => 0 : nothing),
  set: () => true,
  apply: () => nothing,
});
globalThis.getComputedStyle ??= () => nothing;
globalThis.window ??= { addEventListener() {}, removeEventListener() {} };

const isSame = (a, b) =>
  !!a && !!b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
/** How often something may be drawn again for one change, before it must be wrong. */
const MOST = 50;
let ids = 0;

/** The elements that `draw` gives, as a page shows them. */
export class Screen {
  #draw;
  /** What each component keeps, by its place. */
  #parts = new Map();
  #seen = new Set();
  #values = new Map();
  #isStale = true;
  #nodes = [];
  #outside = [];
  /** All elements that it shows, and those that someone can reach, once somebody has asked for them. */
  #shown;
  #near;
  #elementFor;
  #measures;
  #hears;
  /**
   * `elementFor` gives what stands for a node in the page, which has its `place` as long as it is there, `measures` says which effects run that only look at it, and
   * `hears` gets each node that someone presses before the node itself hears of that.
   */
  constructor(
    draw,
    {
      elementFor = () => nothing,
      measures = () => false,
      hears = () => {},
    } = {}
  ) {
    this.#draw = draw;
    this.#elementFor = elementFor;
    this.#measures = measures;
    this.#hears = hears;
  }

  html() {
    const nodes = this.#show().map(back);
    return renderToStaticMarkup(element(React.Fragment, null, ...nodes));
  }
  /** Says that something has changed from which it is drawn. */
  change() {
    this.#isStale = true;
    this.#show();
  }
  /** Takes it away. Nothing that comes later shows anything. */
  close() {
    for (const [place, part] of this.#parts) this.#drop(place, part);
    this.#isStale = true;
  }

  /** The first element that is like this, with its `tag` and its `props`. */
  find(is) {
    return this.#all().find(is);
  }
  /** What can be pressed, by the names that a screen reader says, or only those elements that are like this. */
  controls(is = () => true) {
    const all = this.#inFront().filter((node) => canPress(node) && is(node));
    return all.map(this.#nameOf);
  }
  /** Presses this, and says whether it can be pressed. */
  press(name) {
    const found = this.#inFront().findLast(
      (node) => canPress(node) && this.#nameOf(node) === name
    );
    if (!found) return false;
    this.#hears(found);
    const { props } = found;
    if (isSwitch(props))
      props.onChange({ target: { checked: !props.checked } });
    else if (props.type === 'radio') props.onChange(eventOn(found));
    else if (props.type === 'submit') {
      let form = found;
      while (form.tag !== 'form') form = form.parent;
      form.props.onSubmit(eventOn(form));
    } else props.onClick(eventOn(found));
    this.#show();
    return true;
  }
  /** The fields that someone can write in, by their names. */
  fields() {
    return this.#inFront().filter(canWrite).map(this.#nameOf);
  }
  /** Writes this in a field, in place of what it says. */
  write(name, value) {
    const found = this.#inFront().findLast(
      (node) => canWrite(node) && this.#nameOf(node) === name
    );
    found.props.onChange({ ...eventOn(found), target: { value } });
    this.#show();
  }
  /** Whether a dialog was in front of everything else when it was drawn last. Nothing is drawn because of this question. */
  get hasDialog() {
    const last = within([...this.#nodes, ...this.#outside]);
    return last.some(({ tag }) => tag === 'dialog');
  }
  /** Presses Escape in it. Browsers cancel a dialog then, unless it takes the key or says that nothing closes it. */
  dismiss() {
    const [found] = this.#inFront();
    if (found?.tag !== 'dialog') return false;
    const { onKeyDown, onCancel, closedby } = found.props;
    let isTaken = false;
    const preventDefault = () => void (isTaken = true);
    onKeyDown?.({ ...keyOn(found, 'Escape'), preventDefault });
    if (!isTaken && closedby !== 'none') onCancel(eventOn(found));
    this.#show();
    return true;
  }
  /** Whether something with this name hears of keys. */
  hears(name) {
    const all = this.#inFront().filter(({ props }) => props.onKeyDown);
    return all.some((node) => this.#nameOf(node) === name);
  }
  /** Presses a key, such as `Escape`, while this has the focus. */
  pressKey(name, key) {
    const found = this.#inFront().findLast(
      (node) => node.props.onKeyDown && this.#nameOf(node) === name
    );
    found?.props.onKeyDown(keyOn(found, key));
    this.#show();
  }
  #all() {
    const nodes = this.#show();
    return (this.#shown ??= within(nodes));
  }
  /** The elements that someone can reach. Nothing behind a dialog is, and nothing that is inert. */
  #inFront() {
    const nodes = this.#show();
    const dialog = this.#all().findLast(({ tag }) => tag === 'dialog');
    const top = dialog ? [dialog] : nodes;
    return (this.#near ??= within(top, ({ props }) => !props.inert));
  }
  #nameOf = (node) => {
    const { id, 'aria-label': label } = node.props;
    if (label) return label;
    const own = id && this.#all().find(({ props }) => props.htmlFor === id);
    const isField = node.tag === 'input' || node.tag === 'textarea';
    return textOf(own || (isField && node.parent) || node);
  };

  /** Draws it until nothing changes any more. What has a place outside comes last. */
  #show() {
    for (let i = 0; this.#isStale; i++) {
      if (i === MOST) throw new Error('This never comes to rest');
      this.#isStale = false;
      this.#seen.clear();
      this.#outside = [];
      this.#shown = this.#near = undefined;
      this.#nodes = this.#expand(this.#draw(), '');
      for (const [place, part] of this.#parts)
        if (!this.#seen.has(place)) this.#drop(place, part);
      for (const place of this.#seen) this.#settle(this.#parts.get(place));
    }
    return [...this.#nodes, ...this.#outside];
  }
  #expand(given, place) {
    if (given === null || given === undefined || typeof given === 'boolean')
      return [];
    if (typeof given === 'string' || typeof given === 'number')
      return [String(given)];
    if (Array.isArray(given))
      return given.flatMap((one, i) =>
        this.#expand(one, `${place}/${one?.key ?? i}`)
      );
    if (given.$$typeof === PORTAL) {
      this.#outside.push(...this.#expand(given.children, `${place}/outside`));
      return [];
    }
    const { type, key, props } = given;
    const inside = `${place}/${key ?? ''}`;
    if (typeof type === 'string') return [this.#element(given, inside)];
    if (typeof type === 'symbol') return this.#expand(props.children, inside);
    if (type.$$typeof === CONTEXT) return this.#within(given, inside);
    const own = type.$$typeof === MEMO ? type.type : type;
    const draw =
      own.$$typeof === FORWARD
        ? () => own.render(props, props.ref)
        : () => own(props);
    return this.#run(draw, `${inside}:${own.name}`);
  }
  #element({ type: tag, key, props }, place) {
    const node = { tag, key, props, place };
    node.children = this.#expand(props.children, place);
    for (const child of node.children)
      if (typeof child === 'object') child.parent = node;
    if (typeof props.ref === 'function') props.ref(this.#elementFor(node));
    else if (props.ref) props.ref.current = this.#elementFor(node);
    return node;
  }
  #within({ type, props }, place) {
    const before = this.#values.get(type);
    this.#values.set(type, props.value);
    const nodes = this.#expand(props.children, place);
    this.#values.set(type, before);
    return nodes;
  }

  /** Runs a component, and again while it changes what it keeps. */
  #run(draw, place) {
    if (!this.#parts.has(place)) this.#parts.set(place, { kept: [] });
    const part = this.#parts.get(place);
    const before = running.H;
    let given;
    for (let i = 0; i === 0 || part.isStale; i++) {
      if (i === MOST) throw new Error(`${place} never comes to rest`);
      part.isStale = false;
      running.H = this.#hooks(part);
      given = draw();
    }
    running.H = before;
    const nodes = this.#expand(given, place);
    // The effects of what is inside come first.
    this.#seen.add(place);
    return nodes;
  }
  #hooks(part) {
    let at = 0;
    const keep = (make) => (part.kept[at++] ??= make());
    const useMemo = (make, needs) => {
      const own = keep(() => ({}));
      if (!isSame(own.needs, needs))
        Object.assign(own, { value: make(), needs });
      return own.value;
    };
    const useState = (first) => {
      const own = keep(() => {
        const value = typeof first === 'function' ? first() : first;
        return { value, set: (next) => this.#set(part, own, next) };
      });
      return [own.value, own.set];
    };
    const useEffect = (start, needs) => {
      keep(() => ({})).next = { start, needs };
    };
    return {
      useState,
      useEffect,
      useMemo,
      useLayoutEffect: (start, needs) =>
        void (this.#measures(needs)
          ? useEffect(start, needs)
          : keep(() => ({}))),
      useRef: (first) => keep(() => ({ current: first })),
      useCallback: (f, needs) => useMemo(() => f, needs),
      useId: () => keep(() => `_r_${(ids++).toString(36)}_`),
      useTransition: () => [false, (start) => void start()],
      useContext: (type) => this.#values.get(type) ?? type._currentValue,
      useEffectEvent(f) {
        const own = keep(() => ({ call: (...given) => own.f(...given) }));
        own.f = f;
        return own.call;
      },
      useSyncExternalStore(listen, read) {
        const [, set] = useState();
        useEffect(() => listen(() => set({})), [listen]);
        return read();
      },
    };
  }
  /** Changes what a component keeps. It is drawn again when whoever did that is through with it. */
  #set(part, own, next) {
    const value = typeof next === 'function' ? next(own.value) : next;
    if (Object.is(value, own.value)) return;
    own.value = value;
    part.isStale = true;
    if (!this.#isStale) setImmediate(() => this.#show());
    this.#isStale = true;
  }
  /** Runs the effects whose needs have changed since they last ran. */
  #settle({ kept }) {
    for (const own of kept) {
      const { next } = own;
      if (!next || isSame(own.needs, next.needs)) continue;
      own.stop?.();
      own.needs = next.needs;
      own.stop = next.start();
    }
  }
  #drop(place, { kept }) {
    this.#parts.delete(place);
    for (const own of kept) own.stop?.();
  }
}

/** These elements and all that are inside, in order, without those that don't count and what they have inside. */
export const within = (nodes, counts = () => true) =>
  nodes.flatMap((node) =>
    typeof node === 'string' || !counts(node)
      ? []
      : [node, ...within(node.children, counts)]
  );
const isSwitch = ({ role, type }) => role === 'switch' || type === 'checkbox';
const canWrite = ({ tag, props: { disabled, type = 'text' } }) =>
  !disabled &&
  (tag === 'textarea' ||
    (tag === 'input' && ['text', 'search', 'url'].includes(type)));
/** Nothing comes of a press on a choice that is already made. */
export const canPress = ({ tag, props }) =>
  !props.disabled &&
  (isSwitch(props) ||
    (props.type === 'radio' && !props.checked) ||
    (tag === 'button' && !!(props.onClick || props.type === 'submit')));
/** What is written in an element. */
export const textOf = (node) =>
  typeof node === 'string' ? node : node.children.map(textOf).join('');
export const eventOn = (target) => ({
  target,
  currentTarget: target,
  preventDefault() {},
  stopPropagation() {},
});
const keyOn = (target, key) => ({ ...eventOn(target), key, nativeEvent: {} });
/** The element as React has it, to be written as HTML. */
const back = (node) =>
  typeof node === 'string'
    ? node
    : element(
        node.tag,
        { ...node.props, key: node.key, ref: undefined, children: undefined },
        ...node.children.map(back)
      );
