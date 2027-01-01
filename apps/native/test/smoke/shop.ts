/** A folder on the web, where an app finds its next version. */
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import type { TestContext } from 'node:test';

/** Serves a folder to this computer. `asked` has what somebody wanted. */
export async function serve(t: TestContext, folder: string) {
  const asked: string[] = [];
  const server = createServer((request, answer) => {
    asked.push(`${request.method} ${request.url}`);
    const { pathname } = new URL(request.url!, 'http://a');
    answer.end(readFileSync(join(folder, pathname)));
  });
  t.after(() => server.close());
  await once(server.listen(0, '127.0.0.1'), 'listening');
  const { port } = server.address() as AddressInfo;
  return { asked, url: `http://127.0.0.1:${port}/` };
}
