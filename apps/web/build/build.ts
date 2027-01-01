/** Builds a website: compiles its Blood, names its files and writes its pages. */
import { readFileSync } from 'node:fs';
import { compile } from './blood.ts';
import { hashed } from './names.ts';
import { Output } from './output.ts';
import { bundle, bundleServer, shorten } from './scripts.ts';
import type { Made, Page, Site } from './site.ts';
import { join, trim } from './styles.ts';

/** What a page does in development: it loads again once there is a new build. */
const RELOAD = `<script>new EventSource('/_/changes').onmessage = () => location.reload()</script>`;

/** `quick` leaves the scripts readable, for development. */
export async function build(name: string, quick: boolean) {
  const { site } = (await import(`../${name}/site.ts`)) as { site: Site };
  compile(site.blood);
  const output = new Output(name);
  const files = site.files();
  const names = new Map<string, string>();

  /** Serves a file under a name that changes with it, and remembers the name. */
  const file = (address: string) => {
    const known = names.get(address);
    if (known) return known;
    const path = files.get(address);
    // The names of fonts change with them already.
    if (!path || address.startsWith('/fonts/')) return address;
    const content = readFileSync(path);
    const made = hashed(path, content);
    output.file(made, content);
    names.set(address, made);
    return made;
  };
  for (const [address, path] of files) output.file(address, readFileSync(path));

  const { files: bundled, scripts } = await bundle(site.scripts, !quick);
  for (const [address, content] of bundled) output.file(address, content);
  const made: Made = {
    file,
    script(name) {
      const script = scripts.get(name);
      if (!script) throw new Error(`There is no script ${name}`);
      const loads = script.loads.map(
        (address) => `<link rel="modulepreload" href="${address}">`
      );
      return `${loads.join('')}<script type="module" src="${script.address}"></script>`;
    },
    inline: shorten,
  };

  const sheets = new Map<string, Promise<string>>();
  const style = async ({ styles, markup }: Page) => {
    const key = styles.join();
    const whole = sheets.get(key) ?? join(styles, file);
    sheets.set(key, whole);
    if (markup) return `<style>${trim(await whole, markup)}</style>`;
    const address = hashed('styles.css', await whole);
    output.file(address, await whole);
    return `<link rel="stylesheet" href="${address}">`;
  };
  for (const page of await site.pages(made)) {
    const html = page.html(await style(page));
    output.page(page, quick ? html.replace('</body>', RELOAD + '$&') : html);
  }
  if (site.server) output.server(await bundleServer(site.server));
  output.finish(site.routes);
  return output;
}
