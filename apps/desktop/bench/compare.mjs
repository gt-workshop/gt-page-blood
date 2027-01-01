import { medianOf, summarize, trialValue, typingStages } from './metrics.mjs';

// Match the grader's 25% margin, with a floor for fast baselines.
const margin = 0.25;
const minimumMs = {
  coldStart: 100,
  typing: 10,
  initialGrade: 50,
  regrade: 50,
  reopen: 100,
};

function isSlower(metric, base, head) {
  return head - base > Math.max(minimumMs[metric], base * margin);
}

function report(trials) {
  return { results: summarize(trials), stages: typingStages(trials) };
}

function compareMetric(metric, trials, reports) {
  const values = {
    base: trials.base.map((trial) => trialValue(trial, metric)),
    head: trials.head.map((trial) => trialValue(trial, metric)),
  };
  const pairs = values.base.map((base, i) => {
    const head = values.head[i];
    return { base, head, slower: isSlower(metric, base, head) };
  });
  const base = medianOf(values.base);
  const head = medianOf(values.head);
  const over = (build) =>
    reports[build].results.find((row) => row.metric === metric).exceeded;
  // Most pairs and the typical trial must agree, so that a few stalls can't
  // decide the result. Crossing a budget that the base meets counts too.
  // Typing skips that rule because its p95 often passes 50 ms on virtual Macs.
  const slower =
    (pairs.filter((pair) => pair.slower).length > pairs.length / 2 &&
      isSlower(metric, base, head)) ||
    (metric !== 'typing' && over('head') && !over('base'));
  return { metric, base, head, pairs, slower };
}

export async function compareBuilds(
  measure,
  runs,
  settle = async () => undefined
) {
  if (!Number.isSafeInteger(runs) || runs < 3)
    throw new Error('Use at least three pairs for a desktop comparison');
  let baseFirst = true;
  async function round(count) {
    const settled = await settle();
    const trials = { base: [], head: [] };
    for (let i = 0; i < count; i++) {
      // Alternate which build goes first to share warm-up and runner drift.
      const order = baseFirst ? ['base', 'head'] : ['head', 'base'];
      baseFirst = !baseFirst;
      for (const build of order) trials[build].push(await measure(build));
    }
    const reports = { base: report(trials.base), head: report(trials.head) };
    return {
      ...reports,
      settled,
      metrics: Object.keys(minimumMs).map((metric) =>
        compareMetric(metric, trials, reports)
      ),
    };
  }

  // macOS checks a new app the first time it opens. Leave that run out.
  for (const build of ['base', 'head']) await measure(build);
  const slowerIn = ({ metrics }) =>
    metrics.filter((row) => row.slower).map((row) => row.metric);
  const rounds = [await round(runs)];
  let regressed = slowerIn(rounds[0]);
  if (regressed.length) {
    rounds.push(await round(runs + 2));
    const repeated = slowerIn(rounds[1]);
    regressed = regressed.filter((metric) => repeated.includes(metric));
  }
  return { rounds, regressed };
}

// With a baseline, a slow machine affects both builds, so only a confirmed
// regression fails. Without one, every budget applies.
export function failedChecks(results, comparison) {
  return results.filter((row) =>
    comparison ? comparison.regressed.includes(row.metric) : row.exceeded
  );
}

export function comparisonSummary(comparison, cpu) {
  const lines = [
    '### Desktop speed on ' + cpu,
    '',
    `A slowdown must exceed ${margin * 100}% and a minimum in most pairs and in the median, or cross a budget the base meets, then repeat in a fresh round.`,
  ];
  for (const [index, round] of comparison.rounds.entries()) {
    lines.push('', `#### Round ${index + 1}`, '');
    if (round.settled) {
      const { seconds, settled, load, busiest } = round.settled;
      lines.push(
        settled
          ? `The machine was quiet after ${seconds} s.`
          : `The machine was still ${Math.round(load * 100)}% busy after ${seconds} s. Busiest: ${busiest.join(', ')}.`,
        ''
      );
    }
    lines.push(
      '| Metric | Base | Head | Budget | Slower pairs | Pairs, base → head |',
      '| --- | ---: | ---: | ---: | ---: | --- |'
    );
    for (const { metric, base, head, pairs, slower } of round.metrics) {
      const { limit } = round.head.results.find((r) => r.metric === metric);
      const times = pairs.map((pair) => {
        const text = `${pair.base.toFixed(0)} → ${pair.head.toFixed(0)}`;
        return pair.slower ? `**${text}**` : text;
      });
      const count = pairs.filter((pair) => pair.slower).length;
      lines.push(
        `| ${slower ? `**${metric}**` : metric} | ${base.toFixed(1)} | ${head.toFixed(1)} | ${limit} | ${count} of ${pairs.length} | ${times.join(', ')} |`
      );
    }
    lines.push(
      '',
      '| Typing stage p95 | Key to input | Input to frame | Frame to task |',
      '| --- | ---: | ---: | ---: |'
    );
    for (const build of ['base', 'head']) {
      const { keyToInput, inputToFrame, frameToTask } = round[build].stages;
      lines.push(
        `| ${build} | ${keyToInput} | ${inputToFrame} | ${frameToTask} |`
      );
    }
  }
  const { regressed } = comparison;
  lines.push(
    '',
    'Times are in ms. Base and head show the median trial. Typing uses the p95 of each trial.',
    '',
    regressed.length
      ? `**Regression confirmed: ${regressed.join(', ')}.**`
      : 'No confirmed regression.',
    ''
  );
  return lines.join('\n');
}
