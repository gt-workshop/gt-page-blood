// The hashes of ../app/git.mjs are those of Git itself: these came from `git write-tree` and `git hash-object`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Git } from '../app/git.mjs';

test('hashes are the ones of Git', () => {
  const git = new Git();
  git.push('main', { 'a.md': 'hello\n', 'b/c.md': 'x', 'b.txt': 'y' });
  assert.equal(
    git.tree('main').sha,
    '208383715e257151121f60f9a46eb5f297d4c7f2'
  );
  const { sha, content } = git.read('main', 'b/c.md');
  assert.equal(sha, 'c1b0730e0133447badcfd47fd144e254807b06e1');
  assert.equal(String(content), 'x');
});

test('a branch keeps its files when another one changes', () => {
  const git = new Git();
  git.push('main', { 'a.md': 'one', 'b.md': 'two' });
  git.push('topic', { 'a.md': 'new', 'b.md': null }, { from: 'main' });
  assert.deepEqual([...git.files('main').keys()], ['a.md', 'b.md']);
  assert.deepEqual([...git.files('topic').keys()], ['a.md']);
  const [main, topic] = [...git.branches.values()];
  assert.ok(git.isAfter(topic, main));
  assert.ok(!git.isAfter(main, topic));
});
