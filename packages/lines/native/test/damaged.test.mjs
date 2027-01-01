// Random paragraphs in fonts whose tables are damaged at random. Nobody knows what the fonts on a computer say, and whatever
// it is, the program goes on. SEEDS=new tries others, and SEED=<the seed that was printed> tries those again.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { seedOr } from '../../../../tools/bloodjs/test/seeds.mts';
import { damage } from './damaged.mjs';
import { build, FONTS, layOut } from './ours.mjs';
import { paragraphOf, randomFrom } from './paragraphs.mjs';

const USUAL = 1;
const seed = seedOr(USUAL);
const often = 40 * Number(process.env.TIMES ?? 1);
// In every program of a Mac, the system takes minutes for some wrong numbers in what a font says about pairs of letters. The
// usual fonts have none of those.
const canBeSlow = process.platform === 'darwin' && seed !== USUAL;
const timeout = 60_000;
const dir = mkdtempSync(join(tmpdir(), 'damaged-'));
let program;

before(() => {
  program = build('lines.native.trial.main', join(dir, 'trial'));
});
after(() => rmSync(dir, { recursive: true }));

test(`paragraphs in ${often} damaged copies of our fonts, from seed ${seed}`, (t) => {
  const r = randomFrom(seed);
  const whole = FONTS.map((path) => readFileSync(path));
  for (let n = 0; n < often; n++) {
    const copies = whole.map((file) => damage(file, r));
    const fonts = copies.map(({ font }, i) => {
      const path = join(dir, `${i}.woff2`);
      writeFileSync(path, font);
      return path;
    });
    const paragraphs = Array.from({ length: 10 }, () => paragraphOf(r));
    try {
      const laid = layOut(program, paragraphs, { fonts, timeout });
      assert.equal(laid.length, paragraphs.length);
    } catch (error) {
      if (canBeSlow && error.code === 'ETIMEDOUT') {
        t.diagnostic(`number ${n} takes too long`);
        continue;
      }
      const wrong = copies.map((copy) => copy.wrong.join(', ')).join('\n');
      assert.fail(
        `number ${n}: ${error.signal ?? ''} ${error.message}\n${wrong}`
      );
    }
  }
});
