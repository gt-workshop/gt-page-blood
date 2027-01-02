// Says the medians of `tools/bench/run.mjs --json` in one line.
import { text } from 'node:stream/consumers';
const all = await text(process.stdin);
const rows = JSON.parse(all.slice(all.indexOf('{'))).results.app;
console.log(rows.map(({ metric, median, p95 }) => `${metric} ${median} (${p95})`).join(', '));
