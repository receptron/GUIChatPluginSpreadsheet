// The summary of a simulation's trials as numpy and scipy give it: `numpy.mean`, `numpy.std(ddof=1)` (both
// summing pairwise as numpy does), `numpy.percentile` (its default "linear" method), the share of trials
// beyond a threshold, and `scipy.stats.spearmanr` (Pearson's correlation of the average ranks).

/** numpy sums blocks of up to this many values with eight running sums, and halves longer runs. */
const PAIRWISE_BLOCK = 128;
const UNROLL = 8;

/** The sum of `values[from, from + count)`, as numpy's `pairwise_sum` adds a float64 array. */
function pairwiseSum(values: number[], from: number, count: number): number {
  if (count < UNROLL) return values.slice(from, from + count).reduce((sum, value) => sum + value, 0);
  if (count > PAIRWISE_BLOCK) {
    const half = Math.floor(count / 2) - (Math.floor(count / 2) % UNROLL);
    return pairwiseSum(values, from, half) + pairwiseSum(values, from + half, count - half);
  }
  const whole = count - (count % UNROLL);
  const lanes = Array.from({ length: UNROLL }, (_lane, lane) => values[from + lane] ?? 0);
  Array.from({ length: whole / UNROLL - 1 }, (_block, block) => from + (block + 1) * UNROLL).forEach((start) =>
    lanes.forEach((sum, lane) => (lanes[lane] = sum + (values[start + lane] ?? 0))),
  );
  const [r0 = 0, r1 = 0, r2 = 0, r3 = 0, r4 = 0, r5 = 0, r6 = 0, r7 = 0] = lanes;
  const blocks = r0 + r1 + (r2 + r3) + (r4 + r5 + (r6 + r7));
  return values.slice(from + whole, from + count).reduce((sum, value) => sum + value, blocks);
}

/** numpy's sum of a whole array. */
export const numpySum = (values: number[]): number => pairwiseSum(values, 0, values.length);

/** `numpy.mean`; NaN for no values. */
export const numpyMean = (values: number[]): number => numpySum(values) / values.length;

/** `numpy.std(values, ddof=1)`: the sample standard deviation; NaN below two values. */
export function sampleSd(values: number[]): number {
  if (values.length < 2) return Number.NaN;
  const mean = numpyMean(values);
  return Math.sqrt(numpySum(values.map((value) => (value - mean) * (value - mean))) / (values.length - 1));
}

/** numpy's `_lerp`: from a toward b by t, taken from b's side when t is at least a half. */
const lerp = (a: number, b: number, t: number): number => (t >= 1 / 2 ? b - (b - a) * (1 - t) : a + (b - a) * t);

/** `numpy.percentile(values, percent)` by the linear method, over values already sorted ascending. */
export function percentileOfSorted(sorted: number[], percent: number): number {
  const q = percent / 100;
  const count = sorted.length;
  const at = (count - 1) * q;
  if (count === 0) return Number.NaN;
  if (at >= count - 1) return sorted[count - 1] ?? Number.NaN;
  if (at < 0) return sorted[0] ?? Number.NaN;
  const below = Math.floor(at);
  return lerp(sorted[below] ?? Number.NaN, sorted[below + 1] ?? Number.NaN, at - below);
}

/** The share of values strictly below (or, `above`, strictly above) a threshold; NaN for no values. */
export const shareBeyond = (values: number[], threshold: number, above: boolean): number =>
  values.filter((value) => (above ? value > threshold : value < threshold)).length / values.length;

/** `scipy.stats.rankdata(values)`: ranks from 1, tied values sharing the mean of their ranks. */
export function averageRanks(values: number[]): number[] {
  const order = values.map((value, at) => ({ value, at })).toSorted((a, b) => a.value - b.value);
  const ranks = Array.from({ length: values.length }, () => 0);
  const start = { at: 0 };
  order.forEach((entry, place) => {
    if (place + 1 < order.length && order[place + 1]?.value === entry.value) return;
    const shared = (start.at + place) / 2 + 1;
    order.slice(start.at, place + 1).forEach((tied) => (ranks[tied.at] = shared));
    start.at = place + 1;
  });
  return ranks;
}

/** Pearson's correlation of two lists of equal length, as `numpy.corrcoef` scales the covariances; null when either is constant. */
export function pearson(xs: number[], ys: number[]): number | null {
  const [meanX, meanY] = [numpyMean(xs), numpyMean(ys)];
  const dx = xs.map((x) => x - meanX);
  const dy = ys.map((y) => y - meanY);
  const scale = 1 / (xs.length - 1);
  const [sxx, syy] = [numpySum(dx.map((d) => d * d)) * scale, numpySum(dy.map((d) => d * d)) * scale];
  if (sxx === 0 || syy === 0) return null;
  const r = (numpySum(dx.map((d, at) => d * (dy[at] ?? 0))) * scale) / Math.sqrt(sxx) / Math.sqrt(syy);
  return Math.min(1, Math.max(-1, r));
}

/** `scipy.stats.spearmanr(xs, ys).statistic`; null when either list is constant or shorter than two. */
export const spearman = (xs: number[], ys: number[]): number | null => (xs.length < 2 ? null : pearson(averageRanks(xs), averageRanks(ys)));
