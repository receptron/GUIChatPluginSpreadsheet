// An input's distribution as a simulate request writes it, read with what is wrong with it: the checks numpy's
// RandomState makes before it draws (`mtrand.pyx`), and the parameters it needs. One line per problem, since
// an agent reads silence as "nothing to report".

import { describeValue } from "./askedRequests";
import type { Distribution } from "./simulationDraws";

/** How many values a discrete distribution may list. */
export const DISCRETE_VALUES = 1000;
/** numpy's tolerance on the probabilities' sum: the square root of float64's machine epsilon. */
export const PROBABILITY_TOLERANCE = Math.sqrt(Number.EPSILON);

const DISTRIBUTION_NAMES = ["normal", "uniform", "triangular", "lognormal", "discrete"] as const;

const PARAMETERS = { normal: ["mean", "sd"], uniform: ["low", "high"], triangular: ["low", "mode", "high"], lognormal: ["mean", "sigma"] } as const;

const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** numpy's `kahan_sum` of the probabilities, the sum it checks against 1. */
export function kahanSum(values: number[]): number {
  const state = { sum: values[0] ?? 0, carry: 0 };
  values.slice(1).forEach((value) => {
    const y = value - state.carry;
    const t = state.sum + y;
    state.carry = t - state.sum - y;
    state.sum = t;
  });
  return state.sum;
}

/** The named numbers of an entry, or the line for each that is not a finite number. */
function numbersOf(entry: Record<string, unknown>, keys: readonly string[]): Map<string, number> | string[] {
  const problems = keys.flatMap((key) => (isFiniteNumber(entry[key]) ? [] : [`"${key}" is ${describeValue(entry[key])}, not a finite number`]));
  if (problems.length > 0) return problems;
  const numbers = new Map<string, number>();
  keys.forEach((key) => {
    const value = entry[key];
    if (isFiniteNumber(value)) numbers.set(key, value);
  });
  return numbers;
}

/** A distribution with its parameters read, or what is wrong with them. */
function shapedOf(name: keyof typeof PARAMETERS, numbers: Map<string, number>): Distribution | string[] {
  const at = (key: string): number => numbers.get(key) ?? Number.NaN;
  const [low, high] = [at("low"), at("high")];
  if (name === "normal") return at("sd") >= 0 ? { distribution: name, mean: at("mean"), sd: at("sd") } : [`"sd" is ${at("sd")}, below 0`];
  if (name === "lognormal") return at("sigma") >= 0 ? { distribution: name, mean: at("mean"), sigma: at("sigma") } : [`"sigma" is ${at("sigma")}, below 0`];
  if (low > high) return [`"low" ${low} is above "high" ${high}`];
  if (name === "uniform")
    return Number.isFinite(high - low) ? { distribution: name, low, high } : [`"high" ${high} minus "low" ${low} overflows, which numpy refuses`];
  const mode = at("mode");
  return mode >= low && mode <= high ? { distribution: name, low, mode, high } : [`"mode" ${mode} is outside [${low}, ${high}]`];
}

/** A list of finite numbers, or null. */
function numberList(value: unknown): number[] | null {
  if (!Array.isArray(value)) return null;
  const list = Array.from(value, (each: unknown) => each);
  return list.every(isFiniteNumber) ? list.filter(isFiniteNumber) : null;
}

/** What is wrong with discrete probabilities beside their values; none when numpy's `choice` takes them. */
function probabilityProblems(values: number[], probabilities: number[] | null): string[] {
  if (probabilities === null) return [`"probabilities" is not a list of finite numbers`];
  if (probabilities.length !== values.length) return [`"probabilities" has ${probabilities.length} entries, "values" ${values.length}`];
  if (probabilities.some((share) => share < 0)) return [`"probabilities" holds a number below 0`];
  const sum = kahanSum(probabilities);
  return Math.abs(sum - 1) > PROBABILITY_TOLERANCE ? [`"probabilities" sum to ${sum}, not 1`] : [];
}

/** A discrete distribution, or what is wrong with it. */
function discreteOf(entry: Record<string, unknown>): Distribution | string[] {
  const values = numberList(entry["values"]);
  if (values === null || values.length === 0 || values.length > DISCRETE_VALUES) {
    return [`"values" is not a list of 1 to ${DISCRETE_VALUES} finite numbers`];
  }
  const probabilities = numberList(entry["probabilities"]);
  const problems = probabilityProblems(values, probabilities);
  return problems.length > 0 || probabilities === null ? problems : { distribution: "discrete", values, probabilities };
}

const isParameterised = (name: unknown): name is keyof typeof PARAMETERS => typeof name === "string" && Object.hasOwn(PARAMETERS, name);

/** The distribution one input entry names, or what is wrong with it. */
export function distributionOf(entry: Record<string, unknown>): Distribution | string[] {
  const name = entry["distribution"];
  if (name === "discrete") return discreteOf(entry);
  if (!isParameterised(name)) return [`"distribution" is ${describeValue(name)}, not one of ${DISTRIBUTION_NAMES.join(", ")}`];
  const numbers = numbersOf(entry, PARAMETERS[name]);
  return Array.isArray(numbers) ? numbers : shapedOf(name, numbers);
}
