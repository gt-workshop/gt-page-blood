/**
 * Writes a site the way that Vercel takes it:
 * https://vercel.com/docs/build-output-api
 */
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { app, dist } from './folders.ts';
import type { Has, Page, Route, Site } from './site.ts';

const FOREVER = 'public, max-age=31536000, immutable';

export class Output {
  /** Where the site ends up. Vercel looks for it in `.vercel/output`. */
  readonly folder: string;
  private readonly draft: string;
  /** Who gets which file when they ask for a page. */
  private readonly choices: Route[] = [];
  /** The address of each page's file, by what is in it. */
  private readonly pages = new Map<string, string>();
  /** The pages that depend on a header of the request, which whoever keeps a copy has to know. */
  private readonly varied = new Map<string, Set<string>>();
  private hasLast = false;

  /** `folder` is where it goes in `dist`. On Vercel it has to be `.vercel/output`. */
  constructor(folder: string) {
    this.folder = process.env.VERCEL
      ? join(app, '.vercel/output')
      : join(dist, folder);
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

  page({ path, also, has }: Page, html: string) {
    if (path.endsWith('.html')) {
      this.hasLast ||= path === '/404.html';
      this.file(path, html);
      return;
    }
    const name = path === '/' ? '/index' : path;
    const known = this.pages.get(html);
    const file = known ?? `/_/${this.pages.size}${name}.html`;
    if (!known) this.write('static' + file, html);
    this.pages.set(html, file);
    const src = `^(?:${[escape(path), also].filter(Boolean).join('|')})$`;
    this.choices.push({ src, has, dest: file });
    for (const { type, key } of has ?? [])
      if (type === 'header')
        this.varied.set(src, (this.varied.get(src) ?? new Set()).add(key));
  }

  /** The function that answers what no file does. */
  server(code: string) {
    this.write('functions/server.func/index.mjs', code);
    this.write(
      'functions/server.func/.vc-config.json',
      json({
        runtime: 'nodejs26.x',
        handler: 'index.mjs',
        launcherType: 'Nodejs',
        shouldAddHelpers: false,
        maxDuration: 15,
      })
    );
  }

  /** Writes the settings and puts the new site in the place of the old one. */
  finish({ first, last }: Site['routes']) {
    this.write(
      'config.json',
      json({
        version: 3,
        // Vercel keeps `.vercel/cache` anyway, where vercel.json has our compiler. Without this line it would also keep all
        // `node_modules`, which pnpm installs in less time than that takes.
        cache: [],
        routes: [
          ...inOrder([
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
          ]),
          { handle: 'filesystem' },
          ...inOrder(last),
          ...(this.hasLast
            ? [{ src: '^/.*$', status: 404, dest: '/404.html' }]
            : []),
        ],
      })
    );
    rmSync(this.folder, { recursive: true, force: true });
    renameSync(this.draft, this.folder);
  }
}

/** Vercel moves the rules after which it goes on to the front, so they stand there on this computer too. */
const inOrder = (routes: Route[]) => [
  ...routes.filter((one) => one.continue),
  ...routes.filter((one) => !one.continue),
];
const json = (value: unknown) => JSON.stringify(value, undefined, 2) + '\n';
const escape = (path: string) => path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whether a request has something, for [Has] conditions that are written here. */
export const hasQuery = (key: string): Has => ({ type: 'query', key });
