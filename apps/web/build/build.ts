/** Builds a website: compiles its Blood, names its files and writes its pages. */
import { readFileSync } from 'node:fs';
import { brotliCompressSync } from 'node:zlib';
import { compile } from './blood.ts';
import { Fonts } from './fonts.ts';
import { hashed } from './names.ts';
import { Output } from './output.ts';
import { bundle, bundleServer, embed, shorten } from './scripts.ts';
import type { Files, Made, Page, Site } from './site.ts';
import { inTwoSteps, join, trim, type Styles } from './styles.ts';

/** What a page does in development: it loads again once there is a new build. */
const RELOAD = `<script>new EventSource('/_/changes').onmessage = () => location.reload()</script>`;

/**
 * `quick` leaves the scripts readable, for development. Otherwise it also tells
 * how much code each script begins with.
 */
export async function build(name: string, quick: boolean, folder = name) {
  const { site } = (await import(`../${name}/site.ts`)) as { site: Site };
  await compile(site.blood);
  const output = new Output(folder);
  const files = await site.files();
  const names = new Map<string, string>();

  /** Serves a file under a name that changes with it, and remembers the name. */
  const file = (address: string) => {
    const known = names.get(address);
    if (known) return known;
    const path = files.get(address);
    // The names of fonts change with them already.
    if (!path || address.startsWith('/fonts/')) return address;
    const content = readFileSync(path);
    const made = hashed(address, content);
    output.file(made, content);
    names.set(address, made);
    return made;
  };
  for (const [address, path] of files) output.file(address, readFileSync(path));
  const fonts = new Fonts(files, site, (address, content) =>
    output.file(address, content)
  );
  /** One stylesheet out of several, in this order. */
  const sheet = async (styles: string[]) =>
    fonts.split(await join(styles, file, site.browsers));
  for (const [address, styles] of Object.entries(site.sheets ?? {})) {
    const content = await sheet(styles);
    const made = hashed(address, content);
    output.file(made, content);
    names.set(address, made);
  }

  const served: Files = {
    file,
    font: (address) => fonts.first(address),
    letters: (font, text) => fonts.only(font, text),
    text: (address, content) => output.file(address, content),
    keep(name, content) {
      const address = hashed(name, content);
      output.file(address, content);
      return address;
    },
  };
  const constants = (await site.constants?.(served)) ?? {};
  const options = { constants, minify: !quick, later: site.later };
  const { files: bundled, scripts } = await bundle(site.scripts, options);
  for (const [address, content] of bundled) output.file(address, content);
  const made: Made = {
    ...served,
    script(name) {
      const script = scripts.get(name);
      if (!script) throw new Error(`There is no script ${name}`);
      const loads = script.loads.map(
        (address) => `<link rel="modulepreload" href="${address}">`
      );
      return `${loads.join('')}<script type="module" src="${script.address}"></script>`;
    },
    async embed(path) {
      const code = await embed(path, site.scripts, scripts, options);
      return `<script type="module">${code}</script>`;
    },
    early: shorten,
    isQuick: quick,
  };

  const sheets = new Map<string, Promise<string>>();
  /** The versions of a page have the same markup, and so the same rules. */
  const known = new Map<string[], Styles>();
  const stylesOf = async (page: Page): Promise<Styles> => {
    const { styles, more = '', markup, first } = page;
    const key = styles.join();
    const whole = sheets.get(key) ?? sheet(styles);
    sheets.set(key, whole);
    const css = (await whole) + more;
    const shown = first ?? markup;
    if (!shown) return { head: `<style>${css}</style>`, end: '' };
    const made =
      known.get(shown) ??
      (first
        ? inTwoSteps(css, first)
        : { head: `<style>${trim(css, shown)}</style>`, end: '' });
    known.set(shown, made);
    return made;
  };
  for (const page of await site.pages(made)) {
    const { head, end } = await stylesOf(page);
    const last = quick ? end + RELOAD : end;
    const html = page.html(head).replace('</body>', () => `${last}</body>`);
    output.page(page, html);
  }
  if (site.server) output.server(await bundleServer(site.server, options));
  output.finish(site.routes);
  return {
    folder: output.folder,
    sizes: quick
      ? []
      : Array.from(scripts, ([name, { address, loads }]) => ({
          name,
          ...sizeOf([address, ...loads].map((one) => bundled.get(one)!)),
        })),
  };
}

/** How many bytes some files have, and how many of them go through the network. */
function sizeOf(files: (string | Uint8Array)[]) {
  const sum = (sizes: number[]) => sizes.reduce((all, one) => all + one, 0);
  return {
    whole: sum(files.map((file) => Buffer.byteLength(file))),
    sent: sum(files.map((file) => brotliCompressSync(file).length)),
  };
}
