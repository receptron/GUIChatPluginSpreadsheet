// The fields of the families simulate draws through numpy's standard exponential and beta (gamma, weibull,
// expon, beta, PERT) and of a draw from a data range, read with one line per problem. Shape and scale carry
// scipy's names, as DIST.FIT spills them, so a fit feeds a simulation as it is; the checks are numpy's.

import { describeValue } from "./askedRequests";
import type { Distribution } from "agentcalc/internal/functions/numpy-legacy-draws-math";

/** A draw from a range's numbers, before the workbook is read. */
interface EmpiricalSource {
  distribution: "empirical";
  source: string;
}

/** An input's distribution as asked: a data range is still its text. */
export type AskedDistribution = Exclude<Distribution, { distribution: "empirical" }> | EmpiricalSource;

export const FAMILY_NAMES = ["gamma", "weibull", "expon", "beta", "pert", "empirical"] as const;
type FamilyName = (typeof FAMILY_NAMES)[number];

/** The fields each family needs; gamma, weibull, expon and beta may also give `loc` (default 0) and `scale` (default 1). */
const NEEDED = { gamma: ["a"], weibull: ["c"], expon: [], beta: ["a", "b"], pert: ["low", "mode", "high"] } as const;
const OPTIONAL_DEFAULTS = { loc: 0, scale: 1 } as const;

export const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** The named numbers of an entry, or the line for each that is not a finite number. */
export function numbersOf(entry: Record<string, unknown>, keys: readonly string[]): Map<string, number> | string[] {
  const problems = keys.flatMap((key) => (isFiniteNumber(entry[key]) ? [] : [`"${key}" is ${describeValue(entry[key])}, not a finite number`]));
  if (problems.length > 0) return problems;
  const numbers = new Map<string, number>();
  keys.forEach((key) => {
    const value = entry[key];
    if (isFiniteNumber(value)) numbers.set(key, value);
  });
  return numbers;
}

/** `loc` and `scale`, their defaults where absent, or the line for each given that is not a finite number. */
function locAndScale(entry: Record<string, unknown>): Map<string, number> | string[] {
  const given = Object.keys(OPTIONAL_DEFAULTS).filter((key) => entry[key] !== undefined);
  const numbers = numbersOf(entry, given);
  if (Array.isArray(numbers)) return numbers;
  Object.entries(OPTIONAL_DEFAULTS).forEach(([key, fallback]) => numbers.set(key, numbers.get(key) ?? fallback));
  return numbers;
}

/** The fields one family reads, or what is wrong with them. */
function fieldsOf(name: keyof typeof NEEDED, entry: Record<string, unknown>): Map<string, number> | string[] {
  const needed = numbersOf(entry, NEEDED[name]);
  if (name === "pert") return needed;
  const optional = locAndScale(entry);
  if (Array.isArray(needed) || Array.isArray(optional)) return [...(Array.isArray(needed) ? needed : []), ...(Array.isArray(optional) ? optional : [])];
  return new Map([...needed, ...optional]);
}

/** The lines for each field numpy wants at least 0 (or above 0) that is not. */
const belowZero = (at: (key: string) => number, keys: string[], strict: boolean): string[] =>
  keys.flatMap((key) => ((strict ? at(key) > 0 : at(key) >= 0) ? [] : [`"${key}" is ${at(key)}, ${strict ? "not above 0" : "below 0"}`]));

/** The lines saying what is wrong with PERT's low, mode and high. */
function pertProblems(low: number, mode: number, high: number): string[] {
  if (low >= high) return [`"low" ${low} is not below "high" ${high}`];
  return mode >= low && mode <= high ? [] : [`"mode" ${mode} is outside [${low}, ${high}]`];
}

/** A family's distribution from its numbers, or what numpy refuses in them. */
function shapedFamily(name: keyof typeof NEEDED, numbers: Map<string, number>): AskedDistribution | string[] {
  const at = (key: string): number => numbers.get(key) ?? Number.NaN;
  const [loc, scale] = [at("loc"), at("scale")];
  const problems = {
    gamma: () => belowZero(at, ["a", "scale"], false),
    weibull: () => belowZero(at, ["c", "scale"], false),
    expon: () => belowZero(at, ["scale"], false),
    beta: () => [...belowZero(at, ["a", "b"], true), ...belowZero(at, ["scale"], false)],
    pert: () => pertProblems(at("low"), at("mode"), at("high")),
  }[name]();
  if (problems.length > 0) return problems;
  if (name === "gamma") return { distribution: name, a: at("a"), scale, loc };
  if (name === "weibull") return { distribution: name, c: at("c"), scale, loc };
  if (name === "expon") return { distribution: name, scale, loc };
  if (name === "beta") return { distribution: name, a: at("a"), b: at("b"), loc, scale };
  return { distribution: name, low: at("low"), mode: at("mode"), high: at("high") };
}

/** A draw from a range: its `source` must be the range's text. */
function empiricalOf(entry: Record<string, unknown>): EmpiricalSource | string[] {
  const source = entry["source"];
  return typeof source === "string" && source.trim() !== ""
    ? { distribution: "empirical", source: source.trim() }
    : [`"source" is ${describeValue(source)}, not a range such as Data!C2:C500`];
}

export const isFamilyName = (name: unknown): name is FamilyName => typeof name === "string" && FAMILY_NAMES.some((each) => each === name);

/** The distribution of an entry naming one of these families, or what is wrong with it. */
export function familyOf(name: FamilyName, entry: Record<string, unknown>): AskedDistribution | string[] {
  if (name === "empirical") return empiricalOf(entry);
  const numbers = fieldsOf(name, entry);
  return Array.isArray(numbers) ? numbers : shapedFamily(name, numbers);
}
