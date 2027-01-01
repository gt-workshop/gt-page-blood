// Keep budgets generous enough for virtualized CI. Times include the UI and
// the live grader's debounce, so the engine benchmarks have separate limits.
const budgets = {
  coldStart: ['median', 2000],
  typing: ['p95', 50],
  initialGrade: ['median', 500],
  regrade: ['median', 350],
  reopen: ['median', 2000],
};

function statistics(times, metric) {
  if (!times.length || times.some((v) => !Number.isFinite(v) || v < 0))
    throw new Error('Missing or invalid timing for ' + metric);
  const sorted = times.toSorted((a, b) => a - b);
  const n = sorted.length;
  return {
    median: (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2,
    p95: sorted[Math.ceil(0.95 * n) - 1],
  };
}

// One value per trial, so that builds can be compared in pairs.
export function trialValue(trial, metric) {
  const [statistic] = budgets[metric];
  return statistics([trial[metric]].flat(), metric)[statistic];
}

export function medianOf(times) {
  return statistics(times, 'pairs').median;
}

// These intervals describe where time went. Their percentiles aren't additive.
export function typingStages(trials) {
  const stages = {};
  for (const name of ['keyToInput', 'inputToFrame', 'frameToTask']) {
    const times = trials.flatMap((trial) => {
      if (trial[name]?.length !== trial.typing.length)
        throw new Error('Missing typing samples for ' + name);
      return trial[name];
    });
    stages[name] = Number(statistics(times, name).p95.toFixed(2));
  }
  return stages;
}

export function summarize(trials) {
  if (trials.some(({ typing }) => !Array.isArray(typing) || !typing.length))
    throw new Error('Missing typing samples');
  return Object.entries(budgets).map(([metric, [statistic, limit]]) => {
    const times = trials.flatMap((trial) => trial[metric]);
    const { median, p95 } = statistics(times, metric);
    return {
      metric,
      samples: times.length,
      median: Number(median.toFixed(2)),
      p95: Number(p95.toFixed(2)),
      statistic,
      limit,
      exceeded: { median, p95 }[statistic] > limit,
    };
  });
}
