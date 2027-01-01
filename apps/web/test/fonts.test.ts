/**
 * Pages first load a part of each font. Every text has to look as it does in
 * the whole font, in all browsers that are here.
 */
import assert from 'node:assert/strict';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import {
  chromium,
  firefox,
  webkit,
  type Browser,
  type Page,
} from 'playwright-core';
import { dist } from '../build/folders.ts';
import { charactersOf } from '../build/subset.ts';
import { visit } from './visit.ts';

const { origin } = await visit('page');
const docs = await visit('docs');

test('styles ask fonts only for what their first parts can do', () => {
  const asked = globSync('{page,docs}/static/{_,assets}/**/*.{css,html}', {
    cwd: dist,
  })
    .map((file) => readFileSync(join(dist, file), 'utf8'))
    .flatMap((css) =>
      Array.from(
        css.matchAll(/font-(?:variant|feature-settings)[\w-]*:([^;}]+)/g),
        ([, value]) => value
      )
    );
  // Two of these are in the list in `build/subset.ts`, and one turns something off.
  assert.deepEqual(Array.from(new Set(asked)).sort(), [
    '"cv05"',
    'none',
    'tabular-nums',
  ]);
});

/** The characters in the `unicode-range` of a rule. */
function rangeOf(rule: string) {
  const [, range = ''] = /unicode-range:([^;}]*)/.exec(rule) ?? [];
  return range.split(',').flatMap((one) => {
    // `U+4??` stands for `U+400-4FF`.
    const [start, end] = one.trim().slice(2).split('-');
    const first = parseInt(start!.replaceAll('?', '0'), 16);
    const last = parseInt(end ?? start!.replaceAll('?', 'F'), 16);
    return Array.from({ length: last - first + 1 }, (_, i) => first + i);
  });
}

for (const site of ['page', 'docs'])
  test(`the rule for a whole font in ${site} names the letters that it has, and no others`, async () => {
    const cwd = join(dist, site, 'static');
    const styles = globSync('{_,assets}/**/*.{css,html}', { cwd })
      .map((file) => readFileSync(join(cwd, file), 'utf8'))
      .flatMap((css) => css.match(/@font-face\{[^}]*\}/g) ?? []);
    const rules = new Set(styles.filter((one) => !one.includes('-latin-')));
    assert.equal(rules.size, 3);
    for (const rule of rules) {
      const [, file] = /url\(\/fonts\/([^)]+)\)/.exec(rule)!;
      const font = readFileSync(join(cwd, 'fonts', file!));
      assert.deepEqual(rangeOf(rule), await charactersOf(font), file);
    }
  });

const engines = [
  () => chromium.launch({ channel: 'chrome' }),
  // Playwright has its own builds of these two, which not every computer has.
  ...[firefox, webkit]
    .filter((one) => existsSync(one.executablePath()))
    .map((one) => () => one.launch()),
];
const browsers: Browser[] = [];
before(async () => {
  browsers.push(...(await Promise.all(engines.map((launch) => launch()))));
});
after(() => Promise.all(browsers.map((one) => one.close())));

/** Does the same in all browsers at once. Each page that `open` gives knows nothing of the others. */
async function everywhere(
  act: (open: () => Promise<Page>, name: string) => Promise<void>
) {
  await Promise.all(
    browsers.map((one) => act(() => one.newPage(), one.browserType().name()))
  );
}

const folder = join(dist, 'page/static/fonts');
const [parts, wholes] = ['-latin-*', '-s.*'].map((end) =>
  globSync(`Katagami*${end}.woff2`, { cwd: folder }).sort()
);
/** What a part has, as single letters. */
const lettersOf = async (file: string) => {
  const all = await charactersOf(readFileSync(join(folder, file)));
  return all.map((one) => String.fromCodePoint(one));
};

/** Texts where letters depend on each other, or on what a style asks for. */
const TEXTS = [
  '-> <- => <= <-> --> <-- ==> |-> ~> :: := != === 3x4 0x1F 12:30',
  'office affluent fjord ffi fl AVATAR To We “A” ‘V’ r. y,',
  '1⁄2 3⁄4 12⁄345 (A) [B] {C} A-B 8-9 a-b A@B 1:2 H:I',
  'l·l L·L ĿL e\u0301 a\u0308 o\u0304 İi ıI Łukasz Dvořák Tiếng Việt',
];
const STYLES = [
  '',
  'font-variant-numeric: tabular-nums',
  "font-feature-settings: 'cv05'",
  'font-variant-ligatures: none',
];

for (const [i, part] of parts!.entries())
  test(`the letters of ${part.split('-')[0]} look as in the whole font`, async () => {
    const all = await lettersOf(part);
    assert.ok(all.length > 400, `${all.length} letters`);
    await everywhere(async (open, engine) => {
      const page = await open();
      await page.goto(`${origin}/legal`);
      const different = await page.evaluate(compare, {
        part,
        whole: wholes![i]!,
        all,
        texts: TEXTS,
        styles: STYLES,
      });
      assert.deepEqual(different, [], engine);
    });
  });

type Compared = Record<'part' | 'whole', string> &
  Record<'all' | 'texts' | 'styles', string[]>;

/** Gives what looks different in the two fonts. This runs in a browser. */
async function compare({ part, whole, all, texts, styles }: Compared) {
  for (const [name, file] of Object.entries({ part, whole })) {
    const face = new FontFace(name, `url(/fonts/${file})`, {
      weight: '100 900',
    });
    document.fonts.add(await face.load());
  }
  const canvas = new OffscreenCanvas(700, 60);
  const pen = canvas.getContext('2d', { willReadFrequently: true })!;
  const different: string[] = [];

  // How close any two letters stand.
  const widths = (font: string, first: string) => {
    pen.font = `450 100px ${font}`;
    return all.map((second) => pen.measureText(first + second).width);
  };
  for (const first of all) {
    const expected = widths('whole', first);
    for (const [i, width] of widths('part', first).entries())
      if (Math.abs(width - expected[i]!) > 0.001)
        different.push(first + all[i]!);
  }

  const draw = (font: string, text: string) => {
    pen.clearRect(0, 0, canvas.width, canvas.height);
    pen.font = font;
    pen.fillText(text, 10, 45);
    return pen.getImageData(0, 0, canvas.width, canvas.height).data.join();
  };
  const rows = Array.from({ length: Math.ceil(all.length / 12) }, (_, i) =>
    all.slice(i * 12, i * 12 + 12).join(' ')
  );
  for (const weight of [100, 400, 650])
    for (const text of [...rows, ...texts])
      if (
        draw(`${weight} 36px whole`, text) !== draw(`${weight} 36px part`, text)
      )
        different.push(`${weight} ${text}`);

  const measure = (font: string, style: string, text: string) => {
    const element = document.createElement('span');
    element.style.cssText = `font: 400 100px ${font}; white-space: pre; ${style}`;
    element.textContent = text;
    document.body.append(element);
    const { width } = element.getBoundingClientRect();
    element.remove();
    return width;
  };
  for (const style of styles)
    for (const text of texts)
      if (measure('whole', style, text) !== measure('part', style, text))
        different.push(`${style} ${text}`);
  return different;
}

/** Lets fonts come late, as over a slow connection and never from a cache. Gives the names of those that a page asks for. */
async function slowFonts(page: Page) {
  const asked: string[] = [];
  await page.route('**/fonts/*', async (route) => {
    const [, name] = /([^/]+)\.woff2$/.exec(route.request().url())!;
    asked.push(name!.replace(/-latin-.{8}$/, '-latin'));
    await new Promise((done) => setTimeout(done, 200));
    await route.continue();
  });
  return asked;
}

test('pages load only the first parts of fonts, and each once', () =>
  everywhere(async (open, engine) => {
    for (const address of [
      ...['/', '/legal/terms', '/connections'].map((path) => origin + path),
      ...['/page/writing', '/grader/api'].map((path) => docs.origin + path),
    ]) {
      const page = await open();
      const asked = await slowFonts(page);
      await page.goto(address, { waitUntil: 'networkidle' });
      const parts = ['KatagamiText', 'KatagamiText_Italic', 'KatagamiMono'].map(
        (one) => `${one}-latin`
      );
      assert.ok(asked.includes(parts[0]!), `${engine} ${address}`);
      assert.deepEqual(
        asked.toSorted(),
        parts.filter((one) => asked.includes(one)).toSorted(),
        `${engine} ${address}`
      );
    }
  }));

/** How wide texts are in a font, once it has loaded what they need. This runs in a browser. */
async function measure({ font, texts }: { font: string; texts: string[] }) {
  const elements = texts.map((text) => {
    const element = document.createElement('div');
    element.style.cssText = `position: fixed; white-space: pre; font: 400 100px '${font}', monospace`;
    element.textContent = text;
    document.body.append(element);
    return element;
  });
  await new Promise((done) => setTimeout(done, 100));
  await document.fonts.ready;
  return elements.map((element) => {
    const { width } = element.getBoundingClientRect();
    element.remove();
    return width;
  });
}

test('a text with other letters gets the whole font for all of its letters', () =>
  everywhere(async (open, engine) => {
    const whole = 'KatagamiText-s.p.0pcx5ymlqbm5x';
    const texts = ['Привет, мир. Г. «Та»', 'Καλημέρα, κόσμε. Τι;', 'x̂ and q̇'];
    const other = await open();
    await other.goto(`${origin}/legal`);
    await other.evaluate(async (whole) => {
      const face = new FontFace('whole', `url(/fonts/${whole}.woff2)`);
      document.fonts.add(await face.load());
    }, whole);
    const expected = await other.evaluate(measure, { font: 'whole', texts });

    const page = await open();
    const asked = await slowFonts(page);
    await page.goto(`${origin}/`, { waitUntil: 'networkidle' });
    asked.length = 0;
    // Some extensions add a stylesheet that the page can't read.
    const url = 'http://extension.test/styles.css';
    const styles = { contentType: 'text/css', body: 'x-y { color: blue }' };
    await page.route(url, (route) => route.fulfill(styles));
    await page.addStyleTag({ url });
    const font = 'Katagami Text';
    // The first part has the letters of a name, and no part of the font has the others.
    await page.evaluate(measure, { font, texts: ['Łódź', '你好', '😀 ✅ ⌚'] });
    assert.equal(asked.length, 0, `${engine}: ${asked.join(', ')}`);
    await page.evaluate(measure, { font, texts });
    assert.ok(asked.includes(whole), engine);
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll('style'))
        .flatMap(({ sheet }) => Array.from(sheet!.cssRules))
        .every(({ cssText }) => !cssText.includes('KatagamiText-latin'))
    );
    // A change of any style must not bring the first part back.
    await page.addStyleTag({ content: 'x-y { color: red }' });
    const seen = await page.evaluate(measure, { font, texts });
    assert.deepEqual(seen, expected, engine);
  }));

/** Notes where each line of a document ends, in every frame in which that changes. This runs in a browser. */
function watch() {
  const seen: string[] = [];
  Object.assign(window, { seen });
  const look = () => {
    const ends = Array.from(
      document.querySelectorAll('.ProseMirror > *'),
      (line) => {
        const range = document.createRange();
        range.selectNodeContents(line);
        return range.getBoundingClientRect().right;
      }
    ).join();
    if (ends !== (seen.at(-1) ?? '')) seen.push(ends);
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

test('whoever comes back sees a document with its fonts from the start', () =>
  everywhere(async (open, engine) => {
    const page = await open();
    // GT Page doesn't wait for long, but this computer can be busy.
    await page.addInitScript(() => {
      const { setTimeout } = window;
      const patient = (act: () => void, time?: number) =>
        time === 200 ? 0 : setTimeout(act, time);
      Object.assign(window, { setTimeout: patient });
    });
    await page.goto(origin);
    await page.click('.ProseMirror');
    await page.keyboard.insertText('Ταξίδι, Привет and ');
    await page.keyboard.press('ControlOrMeta+i');
    await page.keyboard.insertText('English');
    const noted = () =>
      page.evaluate(() => localStorage['gt-page-fonts'] as string);
    await page.waitForFunction(() =>
      /KatagamiText-s.*KatagamiText_Italic-latin/.test(
        localStorage['gt-page-fonts'] as string
      )
    );
    const before = await noted();

    await page.addInitScript(watch);
    const text = page.getByText('Ταξίδι, Привет and English');
    await slowFonts(page);
    // It takes a moment until the text is saved.
    do await page.reload({ waitUntil: 'networkidle' });
    while (!(await text.count()));
    const seen = await page.evaluate(
      () => (window as unknown as { seen: string[] }).seen
    );
    assert.equal(seen.length, 1, `${engine}: ${seen.join(' then ')}`);
    assert.equal(await noted(), before, engine);
  }));
