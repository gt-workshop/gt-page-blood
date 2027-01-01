// The original's frame by itself: how it looks in the page, and what it makes of a message.
import { original } from '../../test/original.mjs';
import { element, Screen } from '../../test/react.mjs';

const { default: Frame } = await original(
  `export { default } from './Frame.tsx'`,
  { folder: 'remix' }
);

const PROPS = {
  doc: { id: 'first', title: '', content: { type: 'doc', content: [] } },
  build: { js: '', css: '' },
  settings: {},
};
/** A page that has nothing but the frame, which is a stand-in too. */
const node = {
  isConnected: true,
  contentWindow: { postMessage: (_, __, [port]) => (line = port.other) },
  ownerDocument: { addEventListener() {}, removeEventListener() {} },
  closest: () => null,
  focus() {},
};
/** The page's end of the line to it. */
let line;
/** What came of the message. */
let did;
class Port {
  postMessage({ codeResult, doc }) {
    if (doc) did ??= { asks: 'document' };
    else did ??= codeResult ? { code: null } : { text: null };
  }
  close() {}
}

const open = (does = {}) =>
  new Screen(() => element(Frame, { ...PROPS, ...does }), {
    elementFor: () => node,
    measures: () => true,
  });

/** The frame as HTML, for a GT Page that is at this address. */
export function frameAt(origin) {
  globalThis.window.location = { origin };
  const screen = open();
  const html = screen.html();
  screen.close();
  return html;
}

/** Gives what the page makes of a message, or nothing when it makes nothing of it. */
export async function theirs(message) {
  globalThis.window.location = { origin: 'https://gt.page' };
  globalThis.MessageChannel = class {
    port1 = new Port();
    port2 = { other: this.port1 };
  };
  did = null;
  const is = (name) => (value) => void (did = { [name]: value });
  const screen = open({
    onReady: () => void (did = { asks: 'changes' }),
    onChange: is('edit'),
    highlightCode: async (blocks) => ((did = { code: blocks }), []),
    runRules: async (text) => ((did = { text }), {}),
    onSettings: is('settings'),
    onPanel: is('panel'),
    onWritingWidth: is('width'),
    onError: is('problem'),
  });
  screen.html();
  const frame = screen.find(({ tag }) => tag === 'iframe');
  frame.props.onLoad({ currentTarget: node });
  line.onmessage({ data: message });
  const made = did;
  await Promise.resolve();
  screen.close();
  return made;
}
