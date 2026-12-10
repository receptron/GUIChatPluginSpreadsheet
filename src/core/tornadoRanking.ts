// A tornado diagram's rows, as decision analysis builds one: each input moved to a low and a high value in
// turn with every other input held at its base, the output read at both ends, and the inputs ranked by
// swing, the distance between the two outputs, largest first (Eschenbach, "Constructing tornado diagrams
// with spreadsheets", The Engineering Economist, 2006).

/** One input's run: the values written and the output read at each. */
export interface TornadoRun<T> {
  input: T;
  low: number;
  high: number;
  atLow: unknown;
  atHigh: unknown;
}

/** A run with its swing: the distance between the two outputs, or null when either is not a finite number. */
export interface RankedRun<T> extends TornadoRun<T> {
  swing: number | null;
}

const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** How far the output moves between the input's two ends, or null when either output is no finite number. */
export const swingOf = (atLow: unknown, atHigh: unknown): number | null => (isFiniteNumber(atLow) && isFiniteNumber(atHigh) ? Math.abs(atHigh - atLow) : null);

/** The runs ranked by swing, largest first, ties in the order given; runs with no swing after them, in the order given. */
export function rankedRuns<T>(runs: TornadoRun<T>[]): RankedRun<T>[] {
  const withSwing = runs.map(({ input, low, high, atLow, atHigh }) => ({ input, low, high, atLow, atHigh, swing: swingOf(atLow, atHigh) }));
  const measured = withSwing.filter((run) => run.swing !== null).toSorted((a, b) => (b.swing ?? 0) - (a.swing ?? 0));
  return [...measured, ...withSwing.filter((run) => run.swing === null)];
}

/** An input's two ends under a relative change `change`: its value less and plus `change` of itself,
 *  its value × (1 − change) and × (1 + change) written so a round value keeps round ends. */
export const relativeEnds = (value: number, change: number): { low: number; high: number } => ({ low: value - value * change, high: value + value * change });
