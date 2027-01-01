// Documents written as HTML, by ours and by the original.
import { serialize } from 'original/schema';
import { randomDocument } from './documents.mjs';
import { equal } from './equal.mjs';

export function write(c, ask) {
  const doc = randomDocument(c);
  equal(ask({ ask: 'write', doc }), serialize(doc), doc);
}
