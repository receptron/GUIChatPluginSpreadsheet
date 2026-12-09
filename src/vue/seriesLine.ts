// A seed of numbers continued along its least-squares line, as Excel's fill handle continues a selection of
// numbers, kept to the digits Excel keeps. Pure.

// The digits Excel keeps for a number, so float noise past them (0.30000000000000004) is not written.
const SIGNIFICANT_DIGITS = 15;

// Rounding the largest numbers up to 15 digits would pass the largest number; those keep every digit.
const kept = (value: number): number => {
  const rounded = Number(value.toPrecision(SIGNIFICANT_DIGITS));
  return Number.isFinite(rounded) ? rounded : value;
};

/** The values up to the first one `keeps` refuses. */
export function takenWhile<T>(values: readonly T[], keeps: (value: T) => boolean): T[] {
  const end = values.findIndex((value) => !keeps(value));
  return end < 0 ? [...values] : values.slice(0, end);
}

/** `count` values continuing `seed` along its least-squares line, positions counted 0, 1, 2, …; one value steps by 1.
 *  The mean is summed in parts, so numbers near the largest do not overflow; the line stops where it leaves the numbers. */
export function linearContinuation(seed: readonly number[], count: number): number[] {
  const n = seed.length;
  const meanX = (n - 1) / 2;
  const meanY = seed.reduce((sum, value) => sum + value / n, 0);
  const spread = seed.reduce((sum, _, x) => sum + (x - meanX) ** 2, 0);
  const slope = n === 1 ? 1 : seed.reduce((sum, value, x) => sum + (x - meanX) * (value - meanY), 0) / spread;
  const line = Array.from({ length: count }, (_, index) => kept(meanY + slope * (n + index - meanX)));
  return takenWhile(line, Number.isFinite);
}
