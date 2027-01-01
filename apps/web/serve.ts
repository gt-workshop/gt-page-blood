/**
 * Serves a site on this computer:
 *
 *   node serve.ts page            what `node build.ts page` made
 *   node serve.ts page --watch    builds it again after every change
 *
 * A page that is open reloads once the new build is there.
 */
import { spawn } from 'node:child_process';
import { watch } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { app, dist, root } from './build/folders.ts';
import { Built, serve } from './serve/server.ts';

const PORTS: Record<string, { watch: number; built: number }> = {
  page: { watch: 9463, built: 9464 },
  docs: { watch: 3012, built: 3013 },
};
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { watch: { type: 'boolean' }, port: { type: 'string' } },
});
const name = positionals[0] ?? 'page';
const ports = PORTS[name];
if (!ports) throw new Error('Say which site: node serve.ts page or docs');
const port = Number(values.port ?? (values.watch ? ports.watch : ports.built));

/** Builds the site in a process of its own, which starts afresh every time. */
const build = () =>
  new Promise<boolean>((done) => {
    const args = [join(app, 'build.ts'), name, '--quick'];
    spawn(process.execPath, args, { stdio: 'inherit' }).on('close', (code) =>
      done(code === 0)
    );
  });

let built: Promise<Built>;
/** The pages that wait to hear of a new build. */
const open = new Set<ServerResponse>();

const load = () => new Built(join(dist, name));
if (values.watch) {
  built = build().then(load);
  let timer: NodeJS.Timeout | undefined;
  const change = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const last = built;
      built = last
        .catch(() => undefined)
        .then(build)
        .then((isNew) => {
          // After a mistake the last build stays.
          if (!isNew) return last;
          for (const page of open) page.write('data: new\n\n');
          return load();
        });
    }, 40);
  };
  const places = ['packages', 'apps/web', 'apps/page', 'apps/docs', 'npm'];
  for (const place of places)
    watch(join(root, place), { recursive: true }, (_, file) => {
      if (file && !/(?:^|\/)(?:dist|node_modules|\.[^/]*)(?:\/|$)/.test(file))
        change();
    });
} else built = Promise.resolve(load());

const server = serve(
  () => built,
  (request, response) => {
    if (request.url !== '/_/changes') return false;
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    response.write('\n');
    open.add(response);
    response.on('close', () => open.delete(response));
    return true;
  }
);
server.listen(port, 'localhost', () =>
  console.warn(`http://localhost:${port}/`)
);
