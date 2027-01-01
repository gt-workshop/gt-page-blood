// Says where `access` and Chrome tell a screen reader different things about a page.

/** What Chrome calls our roles: in its protocol, and the number that it has for them inside. */
const ROLES = {
  Alert: 'alert 2',
  AlertDialog: 'alertdialog 3',
  Article: 'article 5',
  Banner: 'banner 94',
  Blockquote: 'blockquote 8',
  Button: 'button 9',
  Cell: 'cell 13',
  Checkbox: 'checkbox 14',
  Choice: 'option 113',
  Code: 'code 16',
  Combobox: 'combobox 171',
  ComboboxButton: 'combobox 21',
  ComboboxGroup: 'combobox 20',
  Complementary: 'complementary 22',
  ContentInfo: 'contentinfo 85',
  Definition: 'definition 29',
  Deletion: 'deletion 24',
  Descriptions: 'DescriptionList 30',
  Details: 'group 34',
  Dialog: 'dialog 35',
  Emphasis: 'emphasis 81',
  Figure: 'figure 84',
  FigureCaption: 'Figcaption 83',
  Form: 'form 87',
  Generic: 'generic 88',
  Group: 'group 93',
  Heading: 'heading 96',
  Image: 'image 99',
  Label: 'LabelText 104',
  LineBreak: 'LineBreak 109',
  Link: 'link 110',
  List: 'list 111',
  ListBox: 'listbox 112',
  ListItem: 'listitem 115',
  ListMarker: 'ListMarker 116',
  Main: 'main 118',
  Mark: 'mark 119',
  Menu: 'menu 122',
  MenuItem: 'menuitem 124',
  MenuItemCheckbox: 'menuitemcheckbox 125',
  Navigation: 'navigation 130',
  Paragraph: 'paragraph 133',
  PopUpButton: 'button 137',
  Progress: 'progressbar 140',
  Radio: 'radio 141',
  RadioGroup: 'radiogroup 142',
  Region: 'region 143',
  Row: 'row 145',
  SearchField: 'searchbox 153',
  Section: 'generic 211',
  SectionFooter: 'sectionfooter 86',
  SectionHeader: 'sectionheader 95',
  Select: 'combobox 209',
  SelectOption: 'option 127',
  Separator: 'separator 157',
  Slider: 'slider 155',
  Status: 'status 159',
  Strong: 'strong 160',
  Summary: 'DisclosureTriangle 37',
  Switch: 'switch 163',
  Tab: 'tab 164',
  TabList: 'tablist 165',
  TabPanel: 'tabpanel 166',
  Table: 'table 167',
  Term: 'term 169',
  Text: 'StaticText 158',
  TextField: 'textbox 170',
  Time: 'time 172',
  ToggleButton: 'button 175',
  Toolbar: 'toolbar 176',
  Tree: 'tree 178',
  TreeItem: 'treeitem 180',
  Video: 'Video 182',
};
const isOne = (...roles) => {
  const all = new Set(roles);
  return ({ role }) => all.has(role);
};
const isField = isOne('TextField', 'SearchField', 'Combobox');
const isSet = isOne('ListBox', 'TabList', 'Tree');
const canBeNeeded = isOne(
  'TextField',
  'Combobox',
  'ComboboxButton',
  'ComboboxGroup',
  'Tree',
  'ListBox',
  'RadioGroup'
);
const hasLevel = isOne('Heading', 'ListItem', 'TreeItem');
const hasNumber = isOne('Slider', 'Separator', 'Progress');

/** What Chrome's protocol says for what we know about a thing. */
export function told(t) {
  const s = t.states;
  const says = (name, state, words) => state && { [name]: words[state] };
  const [now, least, most] = (s.range ?? '').split(',').map(Number);
  return {
    role: ROLES[t.role] ?? t.role,
    name: t.name,
    description: t.description,
    value: !hasNumber(t) ? t.value : s.range ? `${now}` : '',
    from: t.name && t.from,
    address: t.role === 'Link' ? !!t.address : undefined,
    disabled: !!s.disabled,
    focusable: !!s.focusable,
    focused: !!s.focused,
    multiline: isField(t) && !!s.multiline,
    busy: !!s.busy,
    modal: !!s.modal,
    multiselectable: isSet(t) ? !!s.multiselectable : undefined,
    invalid: !!s.invalid,
    readonly: !!s.readonly,
    required: canBeNeeded(t) ? !!s.required : undefined,
    selected: { Yes: true, No: false }[s.selected],
    expanded: { Yes: true, No: false }[s.expanded],
    hasPopup: s.popup?.toLowerCase(),
    live: s.live?.toLowerCase(),
    autocomplete: s.suggests?.toLowerCase(),
    level: hasLevel(t) && t.level ? t.level : undefined,
    keyshortcuts: t.keys || undefined,
    ...says('orientation', s.lies, {
      Across: 'horizontal',
      Upright: 'vertical',
    }),
    ...says(t.role === 'ToggleButton' ? 'pressed' : 'checked', s.checked, {
      Yes: 'true',
      No: 'false',
      Mixed: 'mixed',
    }),
    ...(s.range && { valuemin: least, valuemax: most }),
  };
}
/** What Chrome says of these only when they are so. */
const PLAIN = new Set(
  'disabled focusable focused multiline busy modal readonly invalid'.split(' ')
);

/** What Chrome says for a page, by the numbers of its nodes, and only about those that are in `ids`. */
export function said({ nodes }, ids) {
  const known = new Set(ids);
  const byId = new Map(nodes.map((node) => [node.nodeId, node]));
  const out = new Map();
  for (const node of nodes) {
    const id = node.backendDOMNodeId;
    if (!known.has(id) || node.ignored || out.has(id)) continue;
    let up = byId.get(node.parentId);
    while (up && (up.ignored || !known.has(up.backendDOMNodeId)))
      up = byId.get(up.parentId);
    const { name, description, value, role, chromeRole, properties } = node;
    const more = {};
    const ties = {};
    for (const { name: what, value: is } of properties ?? []) {
      if (UNSAID.has(what)) continue;
      if (is.relatedNodes)
        ties[what] = is.relatedNodes.map((n) => n.backendDOMNodeId);
      else more[what] = is.value;
    }
    const { url, ...states } = more;
    for (const one of PLAIN)
      states[one] =
        states[one] === 'true' || !!(states[one] && states[one] !== 'false');
    out.set(id, {
      role: `${role.value} ${chromeRole?.value}`,
      name: name?.value ?? '',
      description: description?.value ?? '',
      value: `${value?.value ?? ''}`,
      from: name?.value && source(name),
      address: role.value.startsWith('link') ? url !== undefined : undefined,
      parent: up?.backendDOMNodeId,
      ties,
      ...states,
    });
  }
  return out;
}

/** Where a name comes from, in our words. */
function source({ sources }) {
  const found = (sources ?? []).find((s) => !s.superseded && s.value?.value);
  const { type, attribute } = found ?? {};
  if (type === 'attribute')
    return { title: 'Title', value: 'Value' }[attribute] ?? 'Given';
  return (
    {
      contents: 'Contents',
      placeholder: 'Placeholder',
      relatedElement: 'Related',
    }[type] ?? 'Nothing'
  );
}

const TIES = {
  controls: 'Controls',
  activedescendant: 'Active',
  labelledby: 'Name',
  describedby: 'Description',
};
/** States that Chrome says more about than somebody can hear, and what we don't keep. */
const UNSAID = new Set([
  'editable',
  'settable',
  'hidden',
  'hiddenRoot',
  'root',
  'atomic',
  'relevant',
  'valuetext',
  'actions',
]);

/**
 * Every difference between what Chrome has `said` and our things: `what` it is, `at` which of the `ids`, and what each side
 * says. The one of our things at a place is that of Chrome with the number there.
 */
export function differences(chrome, ids, ours) {
  const found = [];
  ids.forEach((id, at) => {
    const [t, c] = [ours.things.get(at), chrome.get(id)];
    const add = (what, own, right) =>
      found.push({ what, at, ours: own, chrome: right });
    if (!t && !c) return;
    if (!t || !c) {
      add(t ? 'too many' : 'missing', t?.role, c?.role);
      return;
    }
    const mine = {
      ...told(t),
      parent: t.parent < 0 ? undefined : ids[t.parent],
    };
    const unheard = new Set(['ties']);
    // The protocol stops at a label without words. What the system hears goes on to the words in a button, or to its title,
    // which doesn't describe it then.
    const isLabelled = !c.name && c.ties.labelledby;
    if (isLabelled)
      for (const what of ['name', 'from', 'labelledby']) unheard.add(what);
    if (isLabelled && t.from === 'Title') unheard.add('description');
    // It doesn't say so of this one.
    if (t.role === 'SearchField') unheard.add('readonly');
    for (const what of new Set([...Object.keys(mine), ...Object.keys(c)])) {
      if (unheard.has(what) || what in TIES) continue;
      if (mine[what] !== c[what])
        add(`${what} of ${t.role}`, mine[what], c[what]);
    }
    for (const [what, why] of Object.entries(TIES)) {
      if (unheard.has(what)) continue;
      const to = ours.ties.filter((tie) => tie.from === at && tie.why === why);
      const mineTo = to.map((tie) => ids[tie.to]).join();
      // Something that Chrome itself ignores can't be active.
      const isThere = (id) => what !== 'activedescendant' || chrome.has(id);
      const theirsTo = (c.ties[what] ?? [])
        .filter((id) => id && isThere(id))
        .join();
      if (mineTo !== theirsTo) add(`${what} of ${t.role}`, mineTo, theirsTo);
    }
  });
  return found;
}
