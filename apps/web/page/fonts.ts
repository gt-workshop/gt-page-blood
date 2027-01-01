/**
 * Takes a whole font for all letters once a text needs more than the first
 * part of it. Two fonts don't know how close a letter of one can stand to a
 * letter of the other.
 */
const taken = new Set<string>();

/** The rules that name a file: that of the whole font, and then that of its first part. */
const rulesOf = (file: string) =>
  Array.from(document.styleSheets)
    .flatMap(({ cssRules }) => Array.from(cssRules))
    .filter((rule) => rule instanceof CSSFontFaceRule)
    .filter(({ style }) => style.getPropertyValue('src').includes(file));

async function take(file: string) {
  const [whole, part] = rulesOf(file);
  if (!whole || !part) return;
  const value = (name: string) => whole.style.getPropertyValue(name);
  const family = value('font-family').replaceAll('"', '');
  const face = new FontFace(family, value('src'), {
    style: value('font-style') || 'normal',
    weight: value('font-weight'),
  });
  document.fonts.add(await face.load());
  // Safari prefers rules to added fonts once any style changes, so this one goes.
  const sheet = part.parentStyleSheet!;
  sheet.deleteRule(Array.from(sheet.cssRules).indexOf(part));
}

// Safari has no event for a font that a page loads later.
new PerformanceObserver((loaded) => {
  for (const { name } of loaded.getEntries()) {
    const [, file] = /\/fonts\/([^/]+\.woff2)$/.exec(name) ?? [];
    if (!file || file.includes('-latin-') || taken.has(file)) continue;
    taken.add(file);
    void take(file);
  }
}).observe({ type: 'resource', buffered: true });
