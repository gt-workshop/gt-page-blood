/**
 * Takes a whole font for all letters once a text needs more than the first
 * part of it. Two fonts don't know how close a letter of one can stand to a
 * letter of the other.
 */
const taken = new Map<string, Promise<void>>();

/** Browsers don't let a page read a stylesheet from elsewhere, such as that of an extension. */
function rulesIn(sheet: CSSStyleSheet) {
  try {
    return Array.from(sheet.cssRules);
  } catch {
    return [];
  }
}

/** The rules that name a file: that of the whole font, and then that of its first part. Another can follow for light letters. */
export const rulesOf = (file: string) =>
  Array.from(document.styleSheets)
    .flatMap(rulesIn)
    .filter((rule) => rule instanceof CSSFontFaceRule)
    .filter(({ style }) => style.getPropertyValue('src').includes(file));

/** Uses a font for all of its letters from now on, as soon as it's here. */
export function take(file: string) {
  const known = taken.get(file) ?? load(file);
  taken.set(file, known);
  return known;
}

async function load(file: string) {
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

export const isPart = (file: string) => file.includes('-latin-');

/** Tells of every font that this page loads, and of those that it has loaded already. */
export function onFont(act: (file: string) => void) {
  // Safari has no event for a font that a page loads later.
  new PerformanceObserver((loaded) => {
    for (const { name } of loaded.getEntries()) {
      const [, file] = /\/fonts\/([^/]+\.woff2)$/.exec(name) ?? [];
      if (file) act(file);
    }
  }).observe({ type: 'resource', buffered: true });
}

onFont((file) => {
  if (!isPart(file)) void take(file);
});
