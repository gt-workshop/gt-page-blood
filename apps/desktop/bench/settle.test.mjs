import assert from 'node:assert/strict';
import test from 'node:test';
import { settle } from './settle.mjs';

function machine(loads) {
  let busy = 0;
  let total = 0;
  let i = -1;
  return {
    wait: async () => {},
    read: () => {
      if (i >= 0) {
        busy += loads[Math.min(i, loads.length - 1)] * 100;
        total += 100;
      }
      i++;
      return { busy, total };
    },
  };
}

test('waits for an unbroken quiet spell', async () => {
  const loads = [0.9, 0.1, 0.1, 0.8, 0.1];
  assert.deepEqual(await settle({ ...machine(loads), samples: 3 }), {
    seconds: 7,
    settled: true,
  });
});

test('gives up on a machine that stays busy and says why', async () => {
  const list = () => ['mds_stores 80%'];
  const result = await settle({ ...machine([0.5]), list, limit: 10 });
  assert.deepEqual(result, {
    seconds: 10,
    settled: false,
    load: 0.5,
    busiest: list(),
  });
});
