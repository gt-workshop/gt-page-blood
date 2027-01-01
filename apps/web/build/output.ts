/**
 * Writes a site the way that Vercel takes it:
 * https://vercel.com/docs/build-output-api
 */
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { app, dist } from './folders.ts';
import type { Has, Page, Route } from './site.ts';

const FOREVER = 'public, max-age=31536000, immutable';

export class Output {
  /** Where the site ends up. Vercel looks for it in `.vercel/output`. */
  readonly folder: string;
  private readonly draft: string;
  /** The address of each page's file. */
  private readonly overrides: Record<string, { path: string }> = {};
  /** Which file a request for a page gets when there are several. */
  private readonly choices: Route[] = [];
  /** The files of those, by what is in them. */
  private readonly versions = new Map<string, string>();
  /** The pages that depend on a header of the request, which whoever keeps a copy has to know. */
  private readonly varied = new Map<string, Set<string>>();
  private hasLast = false;
  private hasServer = false;

  constructor(name: string) {
    this.folder = process.env.VERCEL
      ? join(app, '.vercel/output')
      : join(dist, name);
    this.draft = this.folder + '.new';
    rmSync(this.draft, { recursive: true, force: true });
  }

  private write(path: string, content: string | Uint8Array) {
    const to = join(this.draft, path);
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, content);
  }

  file(address: string, content: string | Uint8Array) {
    this.write('static' + address, content);
  }

  page({ path, has }: Page, html: string) {
    const name = path === '/' ? 'index' : path.slice(1);
    if (!has) {
      this.write(`static/${name}.html`, html);
      if (path === '/404') this.hasLast = true;
      else if (path !== '/') this.overrides[name + '.html'] = { path: name };
      return;
    }
    const known = this.versions.get(html);
    const file = known ?? `/_/${this.versions.size}/${name}.html`;
    if (!known) this.write('static' + file, html);
    this.versions.set(html, file);
    const src = `^${escape(path)}$`;
    this.choices.push({ src, has, dest: file });
    for (const { type, key } of has)
      if (type === 'header')
        this.varied.set(src, (this.varied.get(src) ?? new Set()).add(key));
  }

  /** The function that answers what no file does. */
  server(code: string) {
    this.hasServer = true;
    this.write('functions/server.func/index.mjs', code);
    this.write(
      'functions/server.func/.vc-config.json',
      json({
        runtime: 'nodejs24.x',
        handler: 'index.mjs',
        launcherType: 'Nodejs',
        shouldAddHelpers: false,
        maxDuration: 15,
      })
    );
  }

  /** Writes the settings and puts the new site in the place of the old one. */
  finish(routes: Route[]) {
    const before = routes.findIndex((route) => 'handle' in route);
    const [first, after] =
      before < 0
        ? [routes, []]
        : [routes.slice(0, before), routes.slice(before + 1)];
    this.write(
      'config.json',
      json({
        version: 3,
        routes: [
          {
            src: '^/assets/.*$',
            headers: { 'Cache-Control': FOREVER },
            continue: true,
          },
          ...first,
          ...Array.from(this.varied, ([src, names]) => ({
            src,
            headers: { Vary: Array.from(names).join(', ') },
            continue: true,
          })),
          ...this.choices,
          { handle: 'filesystem' },
          ...after,
          ...(this.hasLast
            ? [{ src: '^/.*$', status: 404, dest: '/404.html' }]
            : []),
        ],
        overrides: this.overrides,
      })
    );
    rmSync(this.folder, { recursive: true, force: true });
    renameSync(this.draft, this.folder);
  }
}

const json = (value: unknown) => JSON.stringify(value, undefined, 2) + '\n';
const escape = (path: string) => path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whether a request has something, for [Has] conditions that are written here. */
export const hasQuery = (key: string): Has => ({ type: 'query', key });
