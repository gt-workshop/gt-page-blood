// A small Git in memory, for the repositories of ./github.mjs. Its objects are Git's own, so every hash is the one that
// Git would give to the same files.
import { createHash } from 'node:crypto';
import { START } from '../time.mjs';

const FILE = '100644';
const FOLDER = '40000';
const WHO = `Ada <ada@example.com> ${START / 1000} +0000`;

/** Git sorts a folder as if its name ended with a slash. */
const sortKey = ({ name, type }) =>
  Buffer.from(type === 'tree' ? `${name}/` : name);

export class Git {
  #objects = new Map();
  /** The newest commit of each branch. */
  branches = new Map();

  #add(type, content, object) {
    const bytes = Buffer.from(content);
    const sha = createHash('sha1')
      .update(`${type} ${bytes.length}\0`)
      .update(bytes)
      .digest('hex');
    this.#objects.set(sha, { type, sha, ...object });
    return sha;
  }

  #get(sha, type) {
    const object = this.#objects.get(sha);
    return object?.type === type ? object : undefined;
  }

  blob = (sha) => this.#get(sha, 'blob');
  commit = (sha) => this.#get(sha, 'commit');

  /** A tree by its hash, by a commit or by the name of a branch. */
  tree(name) {
    const commit = this.commit(this.branches.get(name) ?? name);
    return this.#get(commit?.tree ?? name, 'tree');
  }

  /** Everything in a tree: its own entries, and with `isDeep` those of its folders too, with their whole path. */
  list({ entries }, isDeep, folder = '') {
    return entries.flatMap(({ name, ...entry }) => {
      const path = folder + name;
      const inside =
        isDeep && entry.type === 'tree'
          ? this.list(this.tree(entry.sha), true, `${path}/`)
          : [];
      return [{ path, ...entry }, ...inside];
    });
  }

  /** The files of a tree by their paths, each with its `mode` and the hash of its content. */
  files(name) {
    const tree = this.tree(name);
    const files = tree
      ? this.list(tree, true).filter(({ type }) => type !== 'tree')
      : [];
    return new Map(files.map(({ path, mode, sha }) => [path, { mode, sha }]));
  }

  /** The bytes of a file on a branch, or in a commit. */
  read(name, path) {
    const file = this.files(name).get(path);
    return file && { ...file, content: this.blob(file.sha).content };
  }

  #writeTree(files) {
    const folders = new Map();
    const entries = [];
    for (const [path, { mode = FILE, sha }] of files) {
      const [name, ...rest] = path.split('/');
      if (rest.length) {
        if (!folders.has(name)) folders.set(name, new Map());
        folders.get(name).set(rest.join('/'), { mode, sha });
      } else entries.push({ name, type: 'blob', mode, sha });
    }
    for (const [name, inside] of folders)
      entries.push({
        name,
        type: 'tree',
        mode: FOLDER,
        sha: this.#writeTree(inside),
      });
    entries.sort((a, b) => Buffer.compare(sortKey(a), sortKey(b)));
    const lines = entries.flatMap(({ mode, name, sha }) => [
      Buffer.from(`${mode} ${name}\0`),
      Buffer.from(sha, 'hex'),
    ]);
    return this.#add('tree', Buffer.concat(lines), { entries });
  }

  /**
   * Changes files of a tree and gives the hash of the new one. `changes` maps a path to its text or bytes, to
   * `{ content, mode }`, or to nothing for a file that goes away.
   */
  change(name, changes) {
    const files = this.files(name);
    for (const [path, change] of Object.entries(changes)) {
      if (change === undefined || change === null) {
        files.delete(path);
        continue;
      }
      const isPlain = typeof change === 'string' || Buffer.isBuffer(change);
      const { content, mode = files.get(path)?.mode } = isPlain
        ? { content: change }
        : change;
      const bytes = Buffer.from(content);
      files.set(path, {
        mode,
        sha: this.#add('blob', bytes, { content: bytes }),
      });
    }
    return this.#writeTree(files);
  }

  /** Makes a commit that no branch has yet. */
  save(tree, parents, message) {
    const lines = [
      `tree ${tree}`,
      ...parents.map((parent) => `parent ${parent}`),
      `author ${WHO}`,
      `committer ${WHO}`,
      '',
      message,
    ];
    return this.#add('commit', lines.join('\n'), { tree, parents, message });
  }

  /** Changes files on a branch, which begins at another one if it's new. */
  push(branch, changes, { from = branch, message = 'Edit' } = {}) {
    const parent = this.branches.get(from);
    const tree = this.change(from, changes);
    const commit = this.save(tree, parent ? [parent] : [], message);
    this.branches.set(branch, commit);
    return commit;
  }

  /** Whether a commit comes after another one. */
  isAfter(commit, earlier) {
    if (commit === earlier) return true;
    const parents = this.commit(commit)?.parents ?? [];
    return parents.some((parent) => this.isAfter(parent, earlier));
  }
}
