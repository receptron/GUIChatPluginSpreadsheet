// A sheet's `scenarios`, as Excel's What-If Analysis > Scenario Manager keeps them: each a name and a set
// of values for cells on the sheet (its changing cells), with an optional comment. An entry that cannot be
// read is left out and named, so a workbook is never refused for one. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { parseSingleCellRef, type CellCoord } from "agentcalc/internal/formulaRefs";
import { isOnExcelGrid } from "agentcalc/internal/excelGrid";
import { indexToColumn } from "agentcalc/internal/parser";
import type { SpreadsheetCellValue } from "./types";

/** Excel's bounds: changing cells in one scenario, and characters in a name. Scenarios on one sheet are bounded too. */
export const SCENARIO_LIMITS = { changingCells: 32, nameLength: 255, scenarios: 64 } as const;

/** One changing cell's value in a scenario. */
export interface ScenarioValue {
  cell: CellCoord;
  /** The cell as written, `$` dropped and upper-cased: `B3`. */
  address: string;
  value: SpreadsheetCellValue;
}

export interface Scenario {
  name: string;
  values: ScenarioValue[];
  comment: string;
}

export interface ScenarioReading {
  scenarios: Scenario[];
  problems: string[];
}

/** The scenario's name, or why it cannot be one. */
function nameOf(raw: unknown, earlier: readonly string[]): string | { problem: string } {
  const name = typeof raw === "string" ? raw.trim() : "";
  if (name === "") return { problem: '"name" must be text, such as "Best case"' };
  if (name.length > SCENARIO_LIMITS.nameLength) return { problem: `"name" is longer than ${SCENARIO_LIMITS.nameLength} characters` };
  return earlier.some((each) => each.toUpperCase() === name.toUpperCase()) ? { problem: `an earlier scenario is named "${name}"` } : name;
}

/** One changing cell's value, or why it cannot be one. */
function valueOf(written: string, raw: unknown): ScenarioValue | string {
  const address = written.trim().replace(/\$/g, "").toUpperCase();
  const cell = address.includes(":") || address.includes("!") || !isOnExcelGrid(address) ? null : parseSingleCellRef(address);
  if (cell === null) return `"${written}" is not one cell on this sheet, such as "B3"`;
  if (typeof raw === "number" && !Number.isFinite(raw)) return `${address}'s value is not a finite number`;
  if (typeof raw === "string" && raw.startsWith("=")) return `${address}'s value is a formula; a scenario holds values`;
  const isValue = typeof raw === "number" || typeof raw === "string" || typeof raw === "boolean";
  return isValue ? { cell, address: `${indexToColumn(cell.col)}${cell.row + 1}`, value: raw } : `${address}'s value must be a number, text or true/false`;
}

/** The changing cells' values, or why they cannot be read. */
function valuesOf(raw: unknown): ScenarioValue[] | string {
  if (!isRecord(raw)) return '"values" must be an object of cells and their values, such as {"B3": 0.04}';
  const read = Object.entries(raw).map(([written, value]) => valueOf(written, value));
  const problem = read.find((each) => typeof each === "string");
  if (typeof problem === "string") return problem;
  const values = read.filter((each): each is ScenarioValue => typeof each !== "string");
  if (values.length === 0 || values.length > SCENARIO_LIMITS.changingCells) return `a scenario changes 1 to ${SCENARIO_LIMITS.changingCells} cells`;
  const repeated = values.find((each, index) => values.findIndex((other) => other.address === each.address) !== index);
  return repeated ? `${repeated.address} is given twice` : values;
}

/** Why `raw` is no scenario, or the scenario it is; `earlier` are the names read before it. */
function scenarioOf(raw: unknown, earlier: readonly string[]): Scenario | string {
  if (!isRecord(raw)) return "it is not an object";
  const name = nameOf(raw["name"], earlier);
  if (typeof name !== "string") return name.problem;
  const values = valuesOf(raw["values"]);
  if (typeof values === "string") return `"${name}": ${values}`;
  const comment = raw["comment"];
  if (comment !== undefined && typeof comment !== "string") return `"${name}": "comment" must be text`;
  return { name, values, comment: comment ?? "" };
}

/** The scenarios `raw` holds, and a sentence for each entry left out (`scenario 2: …`). */
export function readScenarios(raw: unknown): ScenarioReading {
  if (raw === undefined || raw === null) return { scenarios: [], problems: [] };
  if (!Array.isArray(raw)) return { scenarios: [], problems: ['"scenarios" must be a list'] };
  const reading: ScenarioReading = { scenarios: [], problems: [] };
  Array.from(raw).forEach((entry: unknown, index) => {
    const read = scenarioOf(
      entry,
      reading.scenarios.map((scenario) => scenario.name),
    );
    if (typeof read === "string") reading.problems.push(`scenario ${index + 1}: ${read}`);
    else if (reading.scenarios.length >= SCENARIO_LIMITS.scenarios)
      reading.problems.push(`scenario ${index + 1}: a sheet keeps at most ${SCENARIO_LIMITS.scenarios} scenarios`);
    else reading.scenarios.push(read);
  });
  return reading;
}
