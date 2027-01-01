import { execFileSync } from 'node:child_process';
import { cpus } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';

function cpuTimes() {
  let busy = 0;
  let total = 0;
  for (const { times } of cpus()) {
    const sum = Object.values(times).reduce((a, b) => a + b, 0);
    total += sum;
    busy += sum - times.idle;
  }
  return { busy, total };
}

// Name what kept the machine busy, so a slow run can be explained.
function busiestProcesses() {
  return execFileSync('ps', ['-Aceo', 'pcpu,comm'], { encoding: 'utf8' })
    .trim()
    .split('\n')
    .slice(1)
    .map((line) => line.trim())
    .sort((a, b) => parseFloat(b) - parseFloat(a))
    .slice(0, 5)
    .map((line) => line.replace(/^(\S+)\s+(.*)$/, '$2 $1%'));
}

// Packaging and copying an app leave macOS scanning and indexing it. Wait for
// that work to finish, but never let a busy machine block the run.
export async function settle({
  read = cpuTimes,
  wait = sleep,
  list = busiestProcesses,
  quiet = 0.2,
  samples = 5,
  limit = 90,
} = {}) {
  let previous = read();
  let calm = 0;
  const loads = [];
  for (let seconds = 1; seconds <= limit; seconds++) {
    await wait(1000);
    const next = read();
    const total = next.total - previous.total;
    const load = total > 0 ? (next.busy - previous.busy) / total : 1;
    previous = next;
    loads.push(load);
    calm = load <= quiet ? calm + 1 : 0;
    if (calm === samples) return { seconds, settled: true };
  }
  const recent = loads.slice(-10);
  const load = recent.reduce((a, b) => a + b, 0) / recent.length;
  return { seconds: limit, settled: false, load, busiest: list() };
}
