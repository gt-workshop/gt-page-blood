// What a finger can hit beside the buttons. A browser gives a tap that hits nothing to something nearby that listens for
// clicks or for a mouse, and what listens around the place of the tap says how far away that may be. So both versions have
// to listen with the same elements, even if nothing comes of it.

const HEARD = new Set([
  ...['click', 'mousedown', 'mouseup'],
  ...['mousemove', 'mouseover', 'mouseout'],
]);
/** A browser counts these in any case. */
const CONTROLS = /^(?:a|button|input|label|option|select|summary|textarea)$/;

/** All other elements in sight that listen for these, in the order of their names. */
export async function listening(devtools) {
  const { result } = await devtools.send('Runtime.evaluate', {
    expression: 'document.documentElement',
  });
  const { objectId } = result;
  const { listeners } = await devtools.send('DOMDebugger.getEventListeners', {
    objectId,
    depth: -1,
  });
  await devtools.send('Runtime.releaseObject', { objectId });
  const heard = listeners.filter(({ type }) => HEARD.has(type));
  const names = await Promise.all(
    [...new Set(heard.map((one) => one.backendNodeId))].map(
      async (backendNodeId) => {
        const { node } = await devtools.send('DOM.describeNode', {
          backendNodeId,
        });
        if (CONTROLS.test(node.localName)) return [];
        return (await hasSize(devtools, backendNodeId)) ? [named(node)] : [];
      }
    )
  );
  return names.flat().toSorted();
}

/** Nobody hits what has no size. The browser says that it has no box for what it doesn't show. */
const hasSize = (devtools, backendNodeId) =>
  devtools.send('DOM.getBoxModel', { backendNodeId }).then(
    ({ model }) => model.width > 0 && model.height > 0,
    () => false
  );

/** An element with its classes, such as `div.note.passive`. */
function named({ localName, attributes }) {
  const at = attributes.indexOf('class');
  const classes = at < 0 ? [] : attributes[at + 1].trim().split(/\s+/);
  return [localName, ...classes.toSorted()].join('.');
}
