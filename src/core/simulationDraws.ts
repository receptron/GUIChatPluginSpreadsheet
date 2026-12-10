// The draws of a Monte Carlo simulation, as numpy's legacy `np.random.RandomState(seed)` makes them, so a run
// equals numpy's: one stream, each input's draws taken in turn from it (numpy 2.5.2, `mtrand.pyx` and
// `legacy-distributions.c`).

import { mersenneTwister } from "../engine/functions/mt19937";

/** A distribution an input is drawn from. `lognormal`'s mean and sigma are those of the underlying normal. */
export type Distribution =
  | { distribution: "normal"; mean: number; sd: number }
  | { distribution: "uniform"; low: number; high: number }
  | { distribution: "triangular"; low: number; mode: number; high: number }
  | { distribution: "lognormal"; mean: number; sigma: number }
  | { distribution: "discrete"; values: number[]; probabilities: number[] };

/** The legacy stream: a double in [0, 1) and a standard normal draw. */
export interface LegacyStream {
  double: () => number;
  gauss: () => number;
}

const [HIGH_SHIFT, LOW_SHIFT] = [5, 6];
/** 2^26 and 2^53: numpy's `next_double` joins 27 and 26 bits of two words into a 53-bit fraction. */
const [HIGH_SCALE, FRACTION_SCALE] = [67_108_864, 9_007_199_254_740_992];

/** The polar method's pair: two points in the unit square's [-1, 1) form, drawn again until inside the unit circle and not 0. */
function polarPair(double: () => number): [number, number, number] {
  for (;;) {
    const x1 = 2 * double() - 1;
    const x2 = 2 * double() - 1;
    const r2 = x1 * x1 + x2 * x2;
    if (r2 < 1 && r2 !== 0) return [x1, x2, r2];
  }
}

/** `np.random.RandomState(seed)`: its doubles, and `legacy_gauss`, which keeps the pair's second value for the next call. */
export function randomState(seed: number): LegacyStream {
  const nextWord = mersenneTwister(seed);
  const double = (): number => ((nextWord() >>> HIGH_SHIFT) * HIGH_SCALE + (nextWord() >>> LOW_SHIFT)) / FRACTION_SCALE;
  const kept = { has: false, value: 0 };
  const gauss = (): number => {
    if (kept.has) {
      kept.has = false;
      return kept.value;
    }
    const [x1, x2, r2] = polarPair(double);
    const f = Math.sqrt((-2 * Math.log(r2)) / r2);
    kept.value = f * x1;
    kept.has = true;
    return f * x2;
  };
  return { double, gauss };
}

/** numpy's `random_triangular`; a constant at low = high, which numpy refuses, still taking its draw. */
function triangularDraw(stream: LegacyStream, low: number, mode: number, high: number): number {
  const u = stream.double();
  if (low === high) return low;
  const base = high - low;
  const leftBase = mode - low;
  if (u <= leftBase / base) return low + Math.sqrt(u * (leftBase * base));
  return high - Math.sqrt((1 - u) * ((high - mode) * base));
}

/** `choice(values, p=probabilities)`'s cumulative weights: the running sum, divided by its last. */
export function cumulativeShares(probabilities: number[]): number[] {
  const sum = { running: 0 };
  const running = probabilities.map((share) => (sum.running += share));
  const total = sum.running;
  return running.map((each) => each / total);
}

/** `cdf.searchsorted(u, side="right")`: how many cumulative weights are at most u, the drawn value's index. */
const indexAbove = (shares: number[], u: number): number => {
  const found = shares.findIndex((share) => share > u);
  return found === -1 ? shares.length - 1 : found;
};

/** `count` draws of one input, from the stream as numpy's method of that name takes them. */
export function drawsOf(stream: LegacyStream, given: Distribution, count: number): number[] {
  const each = (draw: () => number): number[] => Array.from({ length: count }, draw);
  switch (given.distribution) {
    case "normal":
      return each(() => given.mean + given.sd * stream.gauss());
    case "uniform":
      return each(() => given.low + (given.high - given.low) * stream.double());
    case "triangular":
      return each(() => triangularDraw(stream, given.low, given.mode, given.high));
    case "lognormal":
      return each(() => Math.exp(given.mean + given.sigma * stream.gauss()));
    case "discrete": {
      const shares = cumulativeShares(given.probabilities);
      return each(() => given.values[indexAbove(shares, stream.double())] ?? Number.NaN);
    }
  }
}

/** Each input's draws, in the order given, all of one input before the next: trial i is draw i of each. */
export const simulationDraws = (seed: number, inputs: Distribution[], count: number): number[][] => {
  const stream = randomState(seed);
  return inputs.map((input) => drawsOf(stream, input, count));
};
