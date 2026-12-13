// A sheet's scenarios after rows or columns are inserted or deleted: each changing cell moves with its
// cell, as a reference in a formula does, and a deleted cell's value is dropped. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { withReferencesShifted, type FormulaHome, type SheetAxisChange } from "agentcalc/internal/referenceShift";

const DELETED = "#REF!";

/** One changing cell and its value after the change, or none once the cell is deleted. */
function shiftedValue([cell, value]: [string, unknown], home: FormulaHome, change: SheetAxisChange): [string, unknown][] {
  const moved = withReferencesShifted(`=${cell}`, home, change).slice(1);
  return moved.includes(DELETED) ? [] : [[moved, value]];
}

/** One scenario after the change; an entry that is not an object, or has no values object, is kept. */
function shiftedScenario(scenario: unknown, home: FormulaHome, change: SheetAxisChange): unknown {
  if (!isRecord(scenario) || !isRecord(scenario["values"])) return scenario;
  const values = Object.entries(scenario["values"]).flatMap((entry) => shiftedValue(entry, home, change));
  return { ...scenario, values: Object.fromEntries(values) };
}

/** `raw` (a sheet's `scenarios`, standing on `home.sheet`) after rows or columns change; anything not a list kept as it is. */
export const shiftedScenarios = (raw: unknown, home: FormulaHome, change: SheetAxisChange): unknown =>
  Array.isArray(raw) ? raw.map((scenario) => shiftedScenario(scenario, home, change)) : raw;
