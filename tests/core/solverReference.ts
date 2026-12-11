// The scipy.optimize reference cases (fixtures/solver-reference.json, from
// tests/tools/generate_solver_reference.py) as workbooks and solve requests, and Excel's Solver sample.

import { readFileSync } from "node:fs";
import type { SolveRequest } from "../../src/core/solveCells.js";
import { isRecord } from "../../src/engine/guards.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { sheet } from "./writtenSheet.js";

/** One scipy reference case, as the generator wrote it. */
export interface ReferenceCase {
  name: string;
  kind: "linear" | "nonlinear";
  goal: "max" | "min";
  variables: number;
  start: number[];
  objective: string;
  constraints: { lhs: string; op: "<=" | ">=" | "="; rhs: number }[];
  whole: number[];
  binary: number[];
  nonNegative: boolean;
  command: string;
  status: "optimal" | "local" | "infeasible" | "unbounded";
  x?: number[];
  value?: number;
  /** For a continuous linear optimum: Excel's shadow prices and reduced costs from linprog's marginals, and whether they are unique. */
  shadowPrices?: number[];
  reducedCosts?: number[];
  pricesUnique?: boolean;
}

const isReferenceCase = (value: unknown): value is ReferenceCase =>
  isRecord(value) && typeof value["name"] === "string" && typeof value["objective"] === "string" && Array.isArray(value["constraints"]);

export const CASES: ReferenceCase[] = ((): ReferenceCase[] => {
  const parsed: unknown = JSON.parse(readFileSync(new URL("./fixtures/solver-reference.json", import.meta.url), "utf8"));
  return Array.isArray(parsed) ? parsed.filter(isReferenceCase) : [];
})();

/** A formula with {i} written as the cell holding variable i. */
const inWorkbook = (formula: string): string => `=${formula.replace(/\{(\d+)\}/g, (_, index: string) => `Inputs!A${Number(index) + 1}`)}`;

/** The case as a workbook: the variables down Inputs!A, the objective in Model!A1, each constraint's left side in Model!B. */
export function workbookOf(reference: ReferenceCase): SpreadsheetSheet[] {
  const inputs = sheet(
    "Inputs",
    reference.start.map((value) => [value]),
  );
  const model = sheet(
    "Model",
    [inWorkbook(reference.objective), ...reference.constraints.map((constraint) => inWorkbook(constraint.lhs))].map((formula, index) =>
      index === 0 ? [formula, ""] : ["", formula],
    ),
  );
  return [inputs, model];
}

/** The case as a solve request over that workbook. */
export function requestOf(reference: ReferenceCase): SolveRequest {
  const marks = [...reference.whole.map((index) => `Inputs!A${index + 1} int`), ...reference.binary.map((index) => `Inputs!A${index + 1} bin`)];
  const constraints = reference.constraints.map((constraint, index) => `Model!B${index + 2} ${constraint.op} ${constraint.rhs}`);
  return {
    objective: "Model!A1",
    goal: reference.goal,
    changing: [`Inputs!A1:A${reference.variables}`],
    constraints: [...constraints, ...marks],
    nonNegative: reference.nonNegative,
  };
}

/** Excel's Solver sample "Product mix" laid out as a sheet: units in Plan!B2:D2, parts used beside the stock, and the profit. */
const PARTS = [
  ["Chassis", 1, 1, 0, 450],
  ["Picture tube", 1, 0, 0, 250],
  ["Speaker cone", 2, 2, 1, 800],
  ["Power supply", 1, 1, 0, 450],
  ["Electronics", 2, 1, 1, 600],
];
export const PRODUCT_MIX: SpreadsheetSheet[] = [
  sheet("Plan", [
    ["", "TV", "Stereo", "Speaker"],
    ["Units", 100, 100, 100],
    ["Profit each", 75, 50, 35],
    ["Profit", "=SUMPRODUCT(B2:D2,B3:D3)"],
  ]),
  sheet(
    "Parts",
    PARTS.map(([name, tv, stereo, speaker, stock], index) => [
      name ?? "",
      tv ?? 0,
      stereo ?? 0,
      speaker ?? 0,
      stock ?? 0,
      `=SUMPRODUCT(B${index + 1}:D${index + 1},Plan!$B$2:$D$2)`,
    ]),
  ),
];
export const MIX: SolveRequest = { objective: "Plan!B4", goal: "max", changing: ["Plan!B2:D2"], constraints: ["Parts!F1:F5 <= Parts!E1:E5"] };
