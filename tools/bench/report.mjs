// The limits, and the numbers of many runs in a few words.

/** What counts, with its limit. They leave room for a machine in the cloud, and include the time until grading starts. */
const LIMITS = {
  coldStart: ['median', 2000],
  typing: ['p95', mostForLetter()],
  initialGrade: ['median', 500],
  regrade: ['median', 350],
  reopen: ['median', 2000],
};
/** Parts of these, which say where the time goes: the page without the browser's own start, and what a key waits for. */
const PARTS = {
  opening: 'median',
  keyToInput: 'p95',
  inputToFrame: 'p95',
  frameToTask: 'p95',
};

/**
 * The one with Windows has no graphics card, and some of its letters take up to 100 ms. The Mac there mostly takes 20, but was slow
 * in everything in 2 of 38 runs: the app took 1,020 ms to start instead of 590, and a letter 48.
 */
function mostForLetter() {
  if (process.platform === 'win32') return 150;
  return process.platform === 'darwin' && process.env.CI ? 75 : 50;
}

/** One row for each number, from all runs. A time that is missing or impossible is an error, never a good result. */
export function summarize(trials) {
  const rows = Object.entries(LIMITS).map(([metric, [statistic, limit]]) => {
    const row = statistics(metric, trials);
    return { ...row, statistic, limit, isOver: row[statistic] > limit };
  });
  for (const [metric, statistic] of Object.entries(PARTS))
    if (trials.some((trial) => metric in trial))
      rows.push({ ...statistics(metric, trials), statistic });
  return rows;
}

function statistics(metric, trials) {
  const times = trials.flatMap((trial) => trial[metric]);
  const isTime = (ms) => Number.isFinite(ms) && ms >= 0;
  if (!times.length || !times.every(isTime))
    throw new Error(`A time for ${metric} is missing or impossible`);
  times.sort((a, b) => a - b);
  const middle = (times.length - 1) / 2;
  const median = (times[Math.floor(middle)] + times[Math.ceil(middle)]) / 2;
  const p95 = times[Math.ceil(0.95 * times.length) - 1];
  const round = (ms) => Math.round(ms * 10) / 10;
  return {
    metric,
    samples: times.length,
    median: round(median),
    p95: round(p95),
  };
}

/** A line for each number, with a column for each version. */
function table(results) {
  const names = Object.keys(results);
  const lines = results[names[0]].map(({ metric, statistic, limit }) => [
    metric,
    statistic,
    limit ? String(limit) : '',
    ...names.map((name) => {
      const row = results[name].find((one) => one.metric === metric);
      if (!row) return '';
      return `${row[statistic]}${row.isOver ? ' over' : ''}`;
    }),
  ]);
  return [['', '', 'limit', ...names], ...lines];
}

export function inWords(results) {
  const rows = table(results);
  const widths = rows[0].map((_, i) =>
    Math.max(...rows.map((row) => row[i].length))
  );
  return rows
    .map((row) =>
      row
        .map((cell, i) =>
          i < 2 ? cell.padEnd(widths[i]) : cell.padStart(widths[i])
        )
        .join('  ')
        .trimEnd()
    )
    .join('\n');
}

export function inMarkdown(results) {
  const [head, ...rows] = table(results);
  const line = (cells) => `| ${cells.join(' | ')} |`;
  const rule = head.map((_, i) => (i < 2 ? '---' : '---:'));
  return [head, rule, ...rows].map(line).join('\n');
}
