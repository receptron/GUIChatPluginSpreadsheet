// What-if data tables, for the agent that asked: output cells' values over a list of values of one
// input cell, or over a grid of values of two, as Excel's Data Table shows them. Each value is
// written into a copy of the sheets and calculated; the workbook itself is never changed.

import { NO_CUSTOM_FUNCTIONS, type CustomFunctionSet } from "../engine/customFunctions";
import { valueText } from "./explainText";
import { enteredAt, formulaIn, isBlankStored, locateCell, type NamedCell, type Workbook } from "./workbookCells";
import { answeredRequests, fullName, requestsNote, sameCell, valuesAfter } from "./whatIfValues";
import type { SpreadsheetSheet } from "./types";

/** How many data tables one reply runs; the rest are counted. */
export const SENSITIVITY_REQUESTS = 3;

/** Each data table's bounds: output cells, input cells, values of each input, and time. */
export interface SensitivityLimits {
  outputs: number;
  inputs: number;
  values: number;
  timeMs: number;
}
export const SENSITIVITY_LIMITS: SensitivityLimits = { outputs: 5, inputs: 2, values: 20, timeMs: 2_000 };

/** One input cell and the values it takes in turn. */
export interface SensitivityInput {
  cell: string;
  values: number[];
}

/** One data table an agent asked for: `cells` calculated for each value of the inputs. */
export interface SensitivityRequest {
  cells: string[];
  inputs: SensitivityInput[];
}

/** A request whose cells were found in the workbook. */
export interface LocatedSensitivity {
  outputs: NamedCell[];
  inputs: { cell: NamedCell; values: number[] }[];
}

/** One calculation: the inputs' values, and each output's value then. */
interface SensitivityRow {
  at: number[];
  values: unknown[];
}

/** The rows calculated, and how many were left at the time limit. */
export interface SensitivityTable {
  rows: SensitivityRow[];
  skipped: number;
}

/** Every combination of one value from each list, the first list's value changing slowest. */
export const valueCombinations = (lists: number[][]): number[][] =>
  lists.reduce<number[][]>((combinations, list) => combinations.flatMap((prefix) => list.map((value) => [...prefix, value])), [[]]);

/** The outputs' values for each combination of input values, until the time limit. */
export function sensitivityTable(workbook: Workbook, located: LocatedSensitivity, now: () => number): SensitivityTable {
  const combinations = valueCombinations(located.inputs.map((input) => input.values));
  const started = now();
  const rows: SensitivityRow[] = [];
  combinations.every((at) => {
    if (now() - started >= SENSITIVITY_LIMITS.timeMs) return false;
    const written = located.inputs.map((input, index) => ({ cell: input.cell, value: at[index] ?? 0 }));
    rows.push({ at, values: valuesAfter(workbook, written, located.outputs) });
    return true;
  });
  return { rows, skipped: combinations.length - rows.length };
}

/** Why a request's sizes are out of bounds, or null. */
function boundsProblem(request: SensitivityRequest): string | null {
  if (request.cells.length === 0) return "it names no output cell";
  if (request.cells.length > SENSITIVITY_LIMITS.outputs) return `it names ${request.cells.length} output cells; at most ${SENSITIVITY_LIMITS.outputs}`;
  if (request.inputs.length === 0 || request.inputs.length > SENSITIVITY_LIMITS.inputs)
    return `it names ${request.inputs.length} input cells; a data table takes one or two`;
  const long = request.inputs.find((input) => input.values.length === 0 || input.values.length > SENSITIVITY_LIMITS.values);
  return long ? `${long.cell} is given ${long.values.length} values; each input takes 1 to ${SENSITIVITY_LIMITS.values}` : null;
}

/** Why an input cell cannot be changed, or null when it holds a number or is blank. */
function inputProblem(workbook: Workbook, cell: NamedCell): string | null {
  const stored = workbook.sheets[cell.sheet]?.data[cell.row]?.[cell.col];
  const name = fullName(workbook, cell);
  if (formulaIn(stored) !== null) return `${name} holds a formula; a data table changes a cell that holds a number`;
  const entered = enteredAt(workbook, cell);
  if (isBlankStored(stored) || typeof entered === "number") return null;
  return `${name} holds ${typeof entered === "string" ? "text" : "a value that is not a number"}, not a number`;
}

/** Why an output cell cannot be tabled, or null. */
function outputProblem(workbook: Workbook, cell: NamedCell, inputs: NamedCell[]): string | null {
  const name = fullName(workbook, cell);
  if (inputs.some((input) => sameCell(input, cell))) return `${name} is both an output and an input cell`;
  return formulaIn(workbook.sheets[cell.sheet]?.data[cell.row]?.[cell.col]) === null ? `${name} holds no formula, so no input changes it` : null;
}

/** Why the located cells cannot be tabled, or null. */
function cellsProblem(workbook: Workbook, located: LocatedSensitivity): string | null {
  const inputs = located.inputs.map((input) => input.cell);
  const [first, second] = inputs;
  if (first && second && sameCell(first, second)) return `both input cells are ${fullName(workbook, first)}`;
  const problems = [...inputs.map((cell) => inputProblem(workbook, cell)), ...located.outputs.map((cell) => outputProblem(workbook, cell, inputs))];
  return problems.find((problem) => problem !== null) ?? null;
}

const found = (cell: NamedCell | string): cell is NamedCell => typeof cell !== "string";

/** The request's cells found in the workbook, or the sentence saying which one is not. */
function locate(workbook: Workbook, request: SensitivityRequest): LocatedSensitivity | string {
  const outputs = request.cells.map((written) => locateCell(workbook, written));
  const inputs = request.inputs.map((input) => ({ cell: locateCell(workbook, input.cell), values: input.values }));
  const missing = [...outputs, ...inputs.map((input) => input.cell)].find((cell) => typeof cell === "string");
  if (typeof missing === "string") return missing;
  return {
    outputs: outputs.filter(found),
    inputs: inputs.flatMap((input) => (found(input.cell) ? [{ cell: input.cell, values: input.values }] : [])),
  };
}

/** One row of a one-input table: `Inputs!B1 = 0.05: Model!C1 = 3, Model!C2 = "x"`. */
function oneInputLine(workbook: Workbook, located: LocatedSensitivity, row: SensitivityRow): string {
  const outputs = located.outputs.map((cell, index) => `${fullName(workbook, cell)} = ${valueText(row.values[index])}`);
  const [input] = located.inputs;
  return `${input ? fullName(workbook, input.cell) : ""} = ${row.at[0] ?? ""}: ${outputs.join(", ")}`;
}

/** One output's grid over two inputs: a line naming it and the columns, then a line per row value. */
function gridLines(workbook: Workbook, located: LocatedSensitivity, rows: SensitivityRow[], output: number): string[] {
  const [rowInput, columnInput] = located.inputs;
  if (!rowInput || !columnInput) return [];
  const [rowName, columnName] = [fullName(workbook, rowInput.cell), fullName(workbook, columnInput.cell)];
  const head = `${fullName(workbook, located.outputs[output] ?? rowInput.cell)}, by ${rowName} (rows) and ${columnName} = ${columnInput.values.join(", ")} (columns):`;
  const lines = rowInput.values.flatMap((value, index) => {
    const cells = rows.slice(index * columnInput.values.length, (index + 1) * columnInput.values.length).map((row) => valueText(row.values[output]));
    return cells.length === 0 ? [] : [`  - ${rowName} = ${value}: ${cells.join(", ")}`];
  });
  return [head, ...lines];
}

/** The table's lines under its heading, by how many inputs it has. */
function tableLines(workbook: Workbook, located: LocatedSensitivity, table: SensitivityTable): string[] {
  if (located.inputs.length === 1) return table.rows.map((row) => oneInputLine(workbook, located, row));
  return located.outputs.flatMap((_, output) => gridLines(workbook, located, table.rows, output));
}

/** One data table's text: a heading, its rows indented under it, and what the time limit left out. */
function tableOne(workbook: Workbook, request: SensitivityRequest, now: () => number): string {
  const bounds = boundsProblem(request);
  if (bounds !== null) return `Data table not run: ${bounds}.`;
  const located = locate(workbook, request);
  if (typeof located === "string") return `Data table: ${located}`;
  const refused = cellsProblem(workbook, located);
  if (refused !== null) return `Data table not run: ${refused}.`;
  const table = sensitivityTable(workbook, located, now);
  const names = located.outputs.map((cell) => fullName(workbook, cell)).join(", ");
  const over = located.inputs.map((input) => fullName(workbook, input.cell)).join(" and ");
  const skipped =
    table.skipped === 0 ? "" : `\n  - ${table.skipped} more value(s) not calculated: the time limit of ${SENSITIVITY_LIMITS.timeMs} ms was reached.`;
  const lines = tableLines(workbook, located, table).map((line) => `\n  ${line.startsWith("  ") ? line : `- ${line}`}`);
  return `Data table of ${names} over ${over} (the workbook is unchanged):${lines.join("")}${skipped}`;
}

/** Each data table asked for, at most SENSITIVITY_REQUESTS of them. `now` is the clock the time limit reads. */
export const sensitivityCells = (
  sheets: SpreadsheetSheet[],
  requests: SensitivityRequest[],
  functions: CustomFunctionSet = NO_CUSTOM_FUNCTIONS,
  now: () => number = Date.now,
): string[] =>
  answeredRequests(sheets, requests, functions, { limit: SENSITIVITY_REQUESTS, noun: "data table(s)" }, (workbook, request) =>
    tableOne(workbook, request, now),
  );

/** The text a reply carries about them, or "" when none were asked for. */
export const sensitivityCellsNote = (lines: string[]): string => requestsNote("Data tables asked for", lines);
