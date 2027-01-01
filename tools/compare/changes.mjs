// Finds which lines two texts have in common.
/** Which lines of `a` and `b` don't match, as runs: [fromA, toA, fromB, toB]. After Myers. */
export function changes(a, b) {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const n = endA - start;
  const m = endB - start;
  if (!n && !m) return [];
  if (!n || !m) return [[start, endA, start, endB]];
  const most = Math.min(n + m, 3000);
  const reach = new Int32Array(2 * most + 2);
  const steps = [];
  let found = false;
  for (let d = 0; d <= most && !found; d++) {
    steps.push(reach.slice(most - d, most + d + 2));
    for (let k = -d; k <= d; k += 2) {
      const at = most + k;
      let x =
        k === -d || (k !== d && reach[at - 1] < reach[at + 1])
          ? reach[at + 1]
          : reach[at - 1] + 1;
      while (x < n && x - k < m && a[start + x] === b[start + x - k]) x++;
      reach[at] = x;
      if (x >= n && x - k >= m) {
        found = true;
        break;
      }
    }
  }
  if (!found) return [[start, endA, start, endB]];
  const runs = [];
  let x = n;
  let y = m;
  for (let d = steps.length - 1; d >= 0; d--) {
    const k = x - y;
    const was = steps[d];
    const at = (key) => was[key + d] ?? 0;
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const from = down ? k + 1 : k - 1;
    const x0 = d ? at(from) : 0;
    const y0 = x0 - from;
    if (!d) break;
    const isNew = down;
    const run = isNew
      ? [start + x0, start + x0, start + y0, start + y0 + 1]
      : [start + x0, start + x0 + 1, start + y0, start + y0];
    const last = runs[0];
    if (last && last[0] === run[1] && last[2] === run[3]) {
      last[0] = run[0];
      last[2] = run[2];
    } else runs.unshift(run);
    x = x0;
    y = y0;
  }
  return runs;
}
