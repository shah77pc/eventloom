/** Event Order Reliability Lab: abstract integer dynamics and a fictional quote detector. */
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const int = (r, a, b) => a + Math.floor(r() * (b - a + 1));
const pick = (r, values) => values[int(r, 0, values.length - 1)];
export function permute(values, r) {
  const a = values.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = int(r, 0, i);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const sigmoid = (x) => 1 / (1 + Math.exp(-x));

export function makeNetwork(seed, { neurons = 8, ticks = 36 } = {}) {
  const r = rng(seed);
  const initial = Array.from({ length: neurons }, () => int(r, 0, 60));
  const threshold = Array.from({ length: neurons }, () => int(r, 85, 115));
  const edges = [];
  const external = [];
  for (let source = 0; source < neurons; source++) {
    for (let k = 0; k < 2; k++) {
      edges.push({ source, target: (source + int(r, 1, neurons - 1)) % neurons,
        weight: pick(r, [-65, -40, 30, 55, 75]), delay: int(r, 1, 3) });
    }
  }
  for (let tick = 0; tick < ticks; tick++) {
    const count = int(r, 1, 4);
    for (let k = 0; k < count; k++) {
      external.push({ tick, target: int(r, 0, neurons - 1),
        weight: pick(r, [-80, -45, 20, 40, 65, 95]) });
    }
  }
  return { neurons, ticks, initial, threshold, edges, external };
}
function validateNetwork(n) {
  if (!Number.isInteger(n.neurons) || n.neurons < 1 || n.neurons > 64 ||
      !Number.isInteger(n.ticks) || n.ticks < 1 || n.ticks > 300 ||
      !Array.isArray(n.initial) || n.initial.length !== n.neurons ||
      !Array.isArray(n.threshold) || n.threshold.length !== n.neurons ||
      !n.initial.every(x => Number.isInteger(x) && Math.abs(x) <= 1000) ||
      !n.threshold.every(x => Number.isInteger(x) && x > 0 && x <= 1000) ||
      !Array.isArray(n.edges) || n.edges.length > 4096 ||
      !Array.isArray(n.external) || n.external.length > 10000)
    throw new RangeError('Invalid bounded network.');
  const validTarget = t => Number.isInteger(t) && t >= 0 && t < n.neurons;
  const validWeight = w => Number.isInteger(w) && Math.abs(w) <= 1000;
  if (!n.edges.every(e => validTarget(e.source) && validTarget(e.target) &&
       validWeight(e.weight) && Number.isInteger(e.delay) && e.delay >= 1 && e.delay <= n.ticks) ||
      !n.external.every(e => validTarget(e.target) && validWeight(e.weight) &&
       Number.isInteger(e.tick) && e.tick >= 0 && e.tick < n.ticks))
    throw new RangeError('Invalid event or non-positive recurrent delay.');
}
/**
 * Each tick begins with one exact integer leak, v <- trunc(7*v/8).
 * Sequential: add arrivals in order, fire/reset immediately on threshold,
 * then ignore that neuron's remaining same-tick arrivals (one-spike budget).
 * Batch: sum all arrivals per neuron, apply once and then check threshold.
 * All spikes schedule identical outgoing edge events, delayed >=1 tick.
 * These are different semantics; neither is asserted physically correct.
 */
export function simulate(network, { mode = 'batch', orderSeed = null } = {}) {
  validateNetwork(network);
  if (!['batch', 'sequential'].includes(mode)) throw new RangeError('Unknown mode.');
  const { neurons, ticks, initial, threshold, edges, external } = network;
  const r = orderSeed === null ? null : rng(orderSeed);
  const states = initial.slice();
  const outgoing = Array.from({ length: neurons }, () => []);
  for (const e of edges) outgoing[e.source].push(e);
  const queue = Array.from({ length: ticks }, () => []);
  for (const e of external) queue[e.tick].push({ target: e.target, weight: e.weight });
  const spikes = [], trajectory = [], arrivals = [];
  for (let tick = 0; tick < ticks; tick++) {
    for (let i = 0; i < neurons; i++) states[i] = Math.trunc((7 * states[i]) / 8);
    const batch = r ? permute(queue[tick], r) : queue[tick];
    const fired = Array(neurons).fill(0);
    const fire = i => {
      fired[i] = 1;
      states[i] = 0;
      for (const e of outgoing[i]) {
        const due = tick + e.delay;
        if (due < ticks) queue[due].push({ target: e.target, weight: e.weight });
      }
    };
    if (mode === 'batch') {
      const totals = Array(neurons).fill(0);
      const touched = Array(neurons).fill(false);
      for (const e of batch) { totals[e.target] += e.weight; touched[e.target] = true; }
      for (let i = 0; i < neurons; i++) {
        if (!touched[i]) continue;
        states[i] += totals[i];
        if (states[i] >= threshold[i]) fire(i);
      }
    } else {
      for (const e of batch) {
        if (fired[e.target]) continue;
        states[e.target] += e.weight;
        if (states[e.target] >= threshold[e.target]) fire(e.target);
      }
    }
    // State at the end of each timestamp, after every arrival has been handled.
    spikes.push(fired);
    trajectory.push(states.slice());
    arrivals.push(batch.length);
  }
  return { spikes, trajectory, arrivals, spikeCount: sum(spikes.flat()) };
}

export function compareRuns(a, b) {
  if (a.spikes.length !== b.spikes.length ||
      a.spikes.some((row, i) => row.length !== b.spikes[i].length))
    throw new RangeError('Shape mismatch.');
  let decisions = 0, absoluteSum = 0, maxAbs = 0, n = 0;
  let firstDivergentTick = null;
  for (let t = 0; t < a.spikes.length; t++) {
    for (let i = 0; i < a.spikes[t].length; i++) {
      const d = Math.abs(a.trajectory[t][i] - b.trajectory[t][i]);
      absoluteSum += d; maxAbs = Math.max(maxAbs, d); n++;
      if (a.spikes[t][i] !== b.spikes[t][i]) { decisions++; if (firstDivergentTick === null) firstDivergentTick = t; }
    }
  }
  return { spikeDecisionDifferences: decisions, stateMae: absoluteSum / n,
    stateMaxAbs: maxAbs, firstDivergentTick, sameSpikeCount: a.spikeCount === b.spikeCount };
}

/** Fictional quotes use arbitrary integer units; no actual currency symbols or market data. */
export function makeQuotes(seed, ticks = 60, sourceCount = 3) {
  const r = rng(seed);
  const batch = [];
  let center = 1000;
  for (let t = 0; t < ticks; t++) {
    center += int(r, -3, 3);
    const label = r() < .22 ? 1 : 0; // Synthetic injection flag; not a future outcome.
    const commonSpread = label ? int(r, 8, 13) : int(r, 2, 8);
    const quotes = [];
    for (let k = 0; k < sourceCount; k++) {
      const bid = center + int(r, -5, 5);
      const spread = Math.max(1, commonSpread + int(r, -3, 3));
      quotes.push({ source: k, bid, ask: bid + spread });
    }
    batch.push({ tick: t, label, quotes });
  }
  return batch;
}
function summarizeQuotes(quotes) {
  if (!quotes.length) throw new RangeError('Empty quote group.');
  if (quotes.some(q => !Number.isInteger(q.bid) || !Number.isInteger(q.ask) ||
      q.ask < q.bid || Math.abs(q.bid) > 1e6 || Math.abs(q.ask) > 1e6))
    throw new RangeError('Invalid fictional quote.');
  const mid2 = sum(quotes.map(q => q.bid + q.ask)) / quotes.length;
  const spread = sum(quotes.map(q => q.ask - q.bid)) / quotes.length;
  return { mid: mid2 / 2, spread };
}
function featureRow(value, ema) {
  const base = ema === null ? value.mid : ema;
  return { x: [1, value.spread / 20, Math.abs(value.mid - base) / 20],
    ema: .8 * base + .2 * value.mid };
}
function trainingFeatures(batches) {
  let ema = null;
  return batches.map(b => {
    const f = featureRow(summarizeQuotes(b.quotes), ema);
    ema = f.ema;
    return { x: f.x, y: b.label };
  });
}
/** Fit logistic model on independent seeded synthetic timestamp-aggregate features. */
export function trainDetector(seeds = Array.from({ length: 12 }, (_, i) => 100 + i)) {
  const samples = seeds.flatMap(seed => trainingFeatures(makeQuotes(seed)));
  if (!samples.length) throw new RangeError('Training samples required.');
  const weights = [0, 0, 0];
  const learningRate = .8, epochs = 600;
  for (let epoch = 0; epoch < epochs; epoch++) {
    const grad = [0, 0, 0];
    for (const { x, y } of samples) {
      const error = sigmoid(sum(x.map((v, i) => v * weights[i]))) - y;
      for (let i = 0; i < grad.length; i++) grad[i] += error * x[i];
    }
    for (let i = 0; i < weights.length; i++) weights[i] -= learningRate * grad[i] / samples.length;
  }
  return { weights, trainingSeeds: seeds.slice(), trainingRows: samples.length, epochs, learningRate };
}
export function detectQuotes(batches, model, { mode = 'batch', orderSeed = null } = {}) {
  if (!['batch', 'sequential'].includes(mode)) throw new RangeError('Unknown detector mode.');
  if (!model?.weights || model.weights.length !== 3 || !model.weights.every(Number.isFinite))
    throw new RangeError('Invalid frozen weights.');
  const r = orderSeed === null ? null : rng(orderSeed);
  let ema = null;
  const output = [];
  for (const b of batches) {
    const quotes = r ? permute(b.quotes, r) : b.quotes;
    const groups = mode === 'batch' ? [quotes] : quotes.map(q => [q]);
    let score = null;
    for (const group of groups) {
      const f = featureRow(summarizeQuotes(group), ema);
      ema = f.ema;
      score = sigmoid(sum(f.x.map((v, i) => v * model.weights[i])));
    }
    output.push({ tick: b.tick, score, alert: Number(score >= .5), label: b.label });
  }
  return output;
}
export function compareDetections(a, b, epsilon = 1e-12) {
  if (a.length !== b.length) throw new RangeError('Different sequence lengths.');
  let scoreDifferences = 0, alertDifferences = 0, absSum = 0, maxAbs = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i].tick !== b[i].tick) throw new RangeError('Different timestamps.');
    const d = Math.abs(a[i].score - b[i].score);
    if (d > epsilon) scoreDifferences++;
    if (a[i].alert !== b[i].alert) alertDifferences++;
    absSum += d; maxAbs = Math.max(maxAbs, d);
  }
  return { scoreDifferences, alertDifferences, scoreMae: absSum / a.length, scoreMaxAbs: maxAbs };
}
