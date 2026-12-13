// Cases a tests/tools/generate_*_reference.py script asked pandas about, and what the engine answers for them.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/** A fixture written by a reference script: the seed it drew from, and its cases. */
export interface PandasReference<Case> {
  seed: number;
  cases: Case[];
}

/** The cases of fixtures/`fileName` that `isCase` accepts; a fixture of another shape has none. */
export function pandasReference<Case>(fileName: string, isCase: (value: unknown) => value is Case): PandasReference<Case> {
  const parsed: unknown = JSON.parse(readFileSync(new URL(`./fixtures/${fileName}`, import.meta.url), "utf8"));
  if (typeof parsed !== "object" || parsed === null || !("seed" in parsed) || !("cases" in parsed)) return { seed: Number.NaN, cases: [] };
  const cases = Array.isArray(parsed.cases) ? parsed.cases.filter(isCase) : [];
  return { seed: Number(parsed.seed), cases };
}

const RELATIVE_TOLERANCE = 1e-9;

/** Whether a calculated number matches pandas' at a relative error of 1e-9 (absolute near 0). */
export const closeToPandas = (actual: number, expected: number): boolean => Math.abs(actual - expected) <= RELATIVE_TOLERANCE * Math.max(1, Math.abs(expected));

/** One test per fixture case, named by `name`, under a suite titled with the fixture's seed. */
export function describeReference<Case>(title: string, reference: PandasReference<Case>, name: (each: Case) => string, check: (each: Case) => void): void {
  describe(`${title} (seed ${reference.seed})`, () => {
    it("has the fixture's cases", () => assert.ok(reference.cases.length > 0));
    reference.cases.forEach((each, index) => it(`case ${index}: ${name(each)}`, () => check(each)));
  });
}

/** Whether a fixture field is a table: a list of rows of numbers, blanks (null) and texts. */
export const isCellTable = (value: unknown): value is (number | string | null)[][] => Array.isArray(value) && value.every(isCellList);

/** Whether a fixture field is a list of numbers, blanks (null) and texts. */
export const isCellList = (value: unknown): value is (number | string | null)[] =>
  Array.isArray(value) && value.every((cell) => cell === null || typeof cell === "number" || typeof cell === "string");
