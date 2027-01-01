// Files that are only in memory, as far as the app's services use Node's own functions for them.
import { readFile } from 'node:fs/promises';

const missing = (path) =>
  Object.assign(new Error(`ENOENT: no such file, '${path}'`), {
    code: 'ENOENT',
  });

/** `all` maps a path to its content. The files of the folder `page` are real, and nothing writes to them. */
export function memoryFiles(all, page) {
  const read = (path, options) => {
    const content = all.get(path);
    if (!content) throw missing(path);
    return options ? content.toString() : content;
  };
  const write = (path, content) => void all.set(path, Buffer.from(content));
  const move = (from, to) => {
    write(to, read(from));
    all.delete(from);
  };
  const remove = (path, { force } = {}) => {
    if (!all.delete(path) && !force) throw missing(path);
  };
  const sync = {
    existsSync: (path) => all.has(path),
    mkdirSync() {},
    readFileSync: read,
    renameSync: move,
    rmSync: remove,
    writeFileSync: write,
  };
  const promises = {
    async open(path) {
      return {
        writeFile: async (content) => write(path, content),
        async close() {},
      };
    },
    readFile: async (path, options) =>
      path.startsWith(page) ? readFile(path, options) : read(path, options),
    rename: async (from, to) => move(from, to),
    async stat(path) {
      const { length: size } = read(path);
      return { size, isFile: () => true };
    },
    unlink: async (path) => remove(path),
  };
  return { sync, promises };
}
