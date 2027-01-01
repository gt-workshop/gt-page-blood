// Reads what is in a page, in a form that is the same for two programs that show the same. Runs in the page.
// `without` is a selector for parts that are left out of this run, and `within` one for the only parts to read.
export function read({ noise, without, within }) {
  const TEXT = 3;
  const ELEMENT = 1;
  const skipped = [...noise.elements, ...(without ? [without] : [])].join(',');
  const closed = noise.contents.join(',');
  const wrappers = noise.wrappers.join(',');
  const last = noise.last.join(',');
  const frames = noise.frames.join(',');
  const dropped = new Set(noise.attributes);
  const unseen = noise.unseen.elements.join(',');
  const references = new Set(noise.references);
  const generated = noise.generatedIds.map((pattern) => new RegExp(pattern));
  const hashes = new RegExp(noise.hashes, 'g');
  const between = new RegExp(noise.between);

  const groups = new Map();
  const isGenerated = (id) => generated.some((pattern) => pattern.test(id));

  const quote = (text) => JSON.stringify(text);
  function plain(text) {
    const own = text
      .replaceAll(location.origin, 'http://page')
      .replace(hashes, '$1$2');
    return noise.moved[own] ?? own;
  }
  /** What a focus or a selection in a part that is left out says. ../difference.mjs doesn't compare it. */
  const LEFT_OUT = '(left out)';
  function isLeftOut(node) {
    const element = node?.nodeType === TEXT ? node.parentElement : node;
    return Boolean(without && element?.closest?.(without));
  }

  // ---- Elements
  /** The ids that attributes name. Until all lines are there, an attribute only has the number of its id. */
  const asked = [];
  function styles(element) {
    const { style } = element;
    const given = [];
    for (const name of style) {
      if (noise.properties.includes(name)) continue;
      const important = style.getPropertyPriority(name) ? ' !important' : '';
      given.push(`${name}: ${style.getPropertyValue(name)}${important}`);
    }
    return given.sort().join('; ');
  }

  function attributes(element) {
    const list = [];
    const say = (name, value) =>
      list.push(value === '' ? name : `${name}=${quote(value)}`);
    for (const { name, value } of element.attributes) {
      if (dropped.has(name) || name === 'class' || name === 'style') continue;
      if (noise.unseen.attributes.includes(name) && element.matches(unseen))
        continue;
      if (/^src(?:doc)?$/.test(name) && element.matches(frames)) continue;
      // ../names.mjs compares these with the other version.
      if (name === 'id') say('id', isGenerated(value) ? '(made up)' : value);
      else if (references.has(name)) {
        const ids = value.split(/\s+/).filter(Boolean);
        say(name, ids.map((id) => `(line of ${asked.push(id) - 1})`).join(' '));
      } else if (name === 'name' && element.type === 'radio') {
        if (!groups.has(value)) groups.set(value, groups.size + 1);
        say('name', `group ${groups.get(value)}`);
      } else say(name, plain(value));
    }
    const style = element.style?.length ? styles(element) : '';
    if (style) say('style', plain(style));
    // What a person changed isn't in the attributes.
    if (element.matches('input, textarea, select')) {
      if (element.type === 'checkbox' || element.type === 'radio') {
        if (element.checked) say('checked', '');
        say('value', element.value);
      } else if (element.type !== 'file') say('value', element.value);
    }
    if (element.matches('option') && element.selected) say('selected', '');
    if (element.matches(':modal')) say('(modal)', '');
    else if (element.matches(':popover-open')) say('(shown)', '');
    if (element.scrollTop || element.scrollLeft)
      say(
        '(scrolled)',
        `${Math.round(element.scrollLeft)}, ${Math.round(element.scrollTop)}`
      );
    if (element === document.activeElement && element !== document.body)
      say('(focused)', '');
    return list.sort();
  }

  function title(element) {
    const name = element.localName;
    const classes = [...element.classList]
      .filter(
        (one) =>
          !noise.classes.includes(one) &&
          !(noise.unseen.classes.includes(one) && element.matches(unseen))
      )
      .map((one) => noise.names[one] ?? one)
      .sort();
    return [name, ...classes].join('.');
  }

  const isWrapper = (node) =>
    node.nodeType === ELEMENT && node.matches(wrappers);
  const isLast = (node) => node.nodeType === ELEMENT && node.matches(last);
  const inside = (node) =>
    [...node.childNodes]
      .flatMap((child) => (isWrapper(child) ? inside(child) : [child]))
      .sort((a, b) => isLast(a) - isLast(b));

  const isBetween = (child, parent) =>
    typeof child === 'string' &&
    between.test(child) &&
    !/^(?:pre|break)/.test(getComputedStyle(parent).whiteSpace);

  const lines = [];
  /** The number of the line that an element with an id is in. */
  const places = new Map();
  function write(node, depth) {
    const pad = '  '.repeat(depth);
    const line = [title(node), ...attributes(node)].join(' ');
    if (node.id && !places.has(node.id)) places.set(node.id, lines.length);
    if (node.matches(closed)) {
      lines.push(pad + line);
      return;
    }
    const all = [];
    for (const child of inside(node)) {
      if (child.nodeType === TEXT) {
        // A text may be in several pieces.
        if (!child.data) continue;
        if (typeof all.at(-1) === 'string') all[all.length - 1] += child.data;
        else all.push(child.data);
      } else if (child.nodeType === ELEMENT && !child.matches(skipped))
        all.push(child);
    }
    const children = all.filter((child) => !isBetween(child, node));
    if (children.length === 1 && typeof children[0] === 'string') {
      lines.push(`${pad}${line} ${quote(children[0])}`);
      return;
    }
    lines.push(pad + line);
    for (const child of children) {
      if (typeof child === 'string') lines.push(`${pad}  ${quote(child)}`);
      else write(child, depth + 1);
    }
  }
  const parts = within
    ? document.querySelectorAll(within)
    : [document.documentElement];
  for (const part of parts) write(part, 0);
  for (const [i, line] of lines.entries())
    if (line.includes('(line of '))
      lines[i] = line.replaceAll(/\(line of (\d+)\)/g, (_, number) => {
        const at = places.get(asked[number]);
        return at === undefined ? '(nothing)' : `(line ${at})`;
      });

  // ---- The selection
  const round = (value) => Math.round(value * 100) / 100;
  function place(rect) {
    return [rect.x, rect.y, rect.width, rect.height].map(round).join(' ');
  }
  /** A browser can hold a caret in an element or in the text beside it. Only the text tells where that is. */
  function inText(node, at) {
    const sides = [
      [node.childNodes[at], 'firstChild'],
      [node.childNodes[at - 1], 'lastChild'],
    ];
    for (const [beside, next] of sides) {
      let near = beside;
      while (near?.nodeType === ELEMENT) near = near[next];
      if (near?.nodeType !== TEXT) continue;
      const range = document.createRange();
      range.setStart(near, next === 'firstChild' ? 0 : near.length);
      return range.getClientRects()[0];
    }
  }
  function selection() {
    const field = document.activeElement;
    if (isLeftOut(field)) return [LEFT_OUT];
    if (field?.matches('input, textarea')) {
      let start = null;
      try {
        start = field.selectionStart;
      } catch {
        // Some fields, such as a number, have no selection that can be read.
      }
      if (start === null) return [];
      return [
        `in the field: ${start} to ${field.selectionEnd}, ${quote(field.value.slice(start, field.selectionEnd))}`,
      ];
    }
    const selected = getSelection();
    if (!selected?.rangeCount || !selected.anchorNode) return [];
    const from = selected.anchorNode;
    if (isLeftOut(from)) return [LEFT_OUT];
    const host = (
      from.nodeType === ELEMENT ? from : from.parentElement
    )?.closest('[contenteditable], .ProseMirror');
    // Nobody sees a caret where nothing can be typed.
    if (!host?.isContentEditable && selected.isCollapsed) return [];
    const offset = (node, at) => {
      if (!host?.contains(node)) return 'outside';
      const range = document.createRange();
      range.setStart(host, 0);
      range.setEnd(node, at);
      let length = range.toString().length;
      // What `noise` says about these goes for their texts too.
      for (const part of host.querySelectorAll(closed))
        if (range.intersectsNode(part) && !part.parentElement.closest(closed))
          length -= part.textContent.length;
      return length;
    };
    const range = selected.getRangeAt(0);
    const rects = [...range.getClientRects()];
    const said = [
      `${host ? title(host) : 'page'}: ${offset(from, selected.anchorOffset)} to ${offset(selected.focusNode, selected.focusOffset)}`,
    ];
    if (selected.isCollapsed) {
      const rect = rects[0] ?? inText(from, selected.anchorOffset);
      said.push(rect ? `caret at ${place(rect)}` : 'caret in an empty line');
    } else {
      said.push(quote(selected.toString()));
      const { x, y, height } = rects[0] ?? range.getBoundingClientRect();
      // How wide it is there only says how many texts a line is made of.
      said.push(`from ${[x, y, height].map(round).join(' ')}`);
    }
    return said;
  }

  /** Where an element is in the page. */
  function pathTo(element) {
    const path = [];
    if (isLeftOut(element)) return LEFT_OUT;
    for (let at = element; at; at = at.parentElement)
      if (at !== document.documentElement && !isWrapper(at))
        path.unshift(title(at));
    return path.slice(-4).join(' > ');
  }

  // ---- What is stored
  async function stored() {
    const list = [];
    // A frame without an origin may not store anything.
    if (window !== window.top) return list;
    const text = (value) => {
      try {
        return sorted(JSON.parse(value));
      } catch {
        return value;
      }
    };
    for (const [name, storage] of [
      ['localStorage', localStorage],
      ['sessionStorage', sessionStorage],
    ])
      for (const key of Object.keys(storage).sort()) {
        const label = `${name} ${key}`;
        // ./store.mjs fills the storage with this, to see what happens when it is full.
        if (
          key !== 'filler' &&
          !RegExp(noise.accounts).test(key) &&
          !noise.notes.includes(label)
        )
          list.push([label, text(storage.getItem(key))]);
      }
    if (document.cookie) list.push(['cookie', document.cookie]);
    for (const { name, version } of await indexedDB.databases()) {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open(name, version);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      for (const store of [...db.objectStoreNames].sort()) {
        const rows = await new Promise((resolve, reject) => {
          const request = db
            .transaction(store, 'readonly')
            .objectStore(store)
            .getAll();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const label = `${name} ${store}`;
        if (rows.length || !noise.emptyStores.includes(label))
          list.push([label, rows.map(sorted)]);
      }
      db.close();
    }
    return list;
  }
  /** The same value with its keys in order, and without those that hold nothing. */
  function sorted(value) {
    if (Array.isArray(value)) return value.map(sorted);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(
      Object.keys(value)
        .filter((key) => value[key] !== undefined)
        .sort()
        .map((key) => [key, sorted(value[key])])
    );
  }

  return stored().then((kept) => ({
    page: lines,
    focus: pathTo(document.activeElement),
    pointed: pathTo([...document.querySelectorAll(':hover')].at(-1)),
    selection: selection(),
    stored: kept,
    title: document.title,
    address: location.href.replace(location.origin, ''),
  }));
}
