// The formula cells an edit moved, each with its result before the edit and after it: the workbook
// as it was is calculated too, and each dependent is found there by unwinding the rows, columns and
// sheets the edits inserted, deleted or added.

import { DEPENDENTS_LISTED, DEPENDENTS_TRACED, dependentSource, dependentsOf, placeName, type Dependent, type Place } from "./dependentCells";
import { placeBefore, type SheetOrigin } from "./editOrigins";
import { changeOrder, changeText, isUnchanged, resultChange, type ResultChange, type ResultState } from "./valueChange";
import { calculatedAt, formulaIn, type Workbook } from "./workbookCells";

/** A dependent with its result on each side of the edit. */
export interface MovedResult {
  dependent: Dependent;
  before: ResultState | null;
  after: ResultState;
  change: ResultChange;
}

/** The values of a calculated area, row by row. */
const areaValues = (workbook: Workbook, sheet: number, area: { top: number; left: number; bottom: number; right: number }): unknown[][] =>
  Array.from({ length: area.bottom - area.top + 1 }, (_row, r) =>
    Array.from({ length: area.right - area.left + 1 }, (_col, c) => calculatedAt(workbook, sheet, area.top + r, area.left + c)),
  );

/** The result of the formula at a place: its value, and the table it spilled. */
function resultAt(workbook: Workbook, { sheet, row, col }: Place): ResultState {
  const value = calculatedAt(workbook, sheet, row, col);
  const spill = (workbook.spills[sheet] ?? []).find(({ anchor }) => anchor.row === row && anchor.col === col);
  return { value, table: spill === undefined ? [[value]] : areaValues(workbook, sheet, spill.area) };
}

/** The result of the formula a place of the edited workbook held before the edits; null when no formula stood there. */
function resultBefore(before: Workbook, origins: SheetOrigin[], place: Place): ResultState | null {
  const origin = origins[place.sheet];
  const at = origin === undefined ? null : placeBefore(origin, place);
  if (at === null || origin?.before === null || origin?.before === undefined) return null;
  const was: Place = { sheet: origin.before, row: at.row, col: at.col };
  return formulaIn(before.sheets[was.sheet]?.data[was.row]?.[was.col]) === null ? null : resultAt(before, was);
}

function movedResult(after: Workbook, before: Workbook, origins: SheetOrigin[], dependent: Dependent): MovedResult {
  const [was, is] = [resultBefore(before, origins, dependent.cell), resultAt(after, dependent.cell)];
  return { dependent, before: was, after: is, change: resultChange(was, is) };
}

/** `Model!C1: 1000 -> 1200 (+200, +20%), from =Inputs!B1*Inputs!B2`. */
const movedText = (workbook: Workbook, { dependent, before, after, change }: MovedResult): string =>
  `${placeName(workbook, dependent.cell, "")}${changeText(before, after, change)}, ${dependentSource(workbook, dependent, "")}`;

/** How many dependents there are, and how many of them changed. */
function countText(results: MovedResult[], stopped: boolean): string {
  const same = results.filter((result) => isUnchanged(result.change)).length;
  const all = stopped ? `more than ${DEPENDENTS_TRACED}; the walk stopped there, and of the first ${results.length}` : `${results.length} in all;`;
  return `${all} ${results.length - same} changed, ${same} unchanged`;
}

/** The dependents of the `starts`, each with its result before and after the edit, the most moved first;
 *  whether the walk stopped with more left. The workbook before is calculated only when there are dependents. */
export function movedResults(after: Workbook, before: () => Workbook, origins: SheetOrigin[], starts: Place[]): { results: MovedResult[]; stopped: boolean } {
  const { dependents, stopped } = dependentsOf(after, starts);
  if (dependents.length === 0) return { results: [], stopped };
  const was = before();
  const results = dependents.map((dependent) => movedResult(after, was, origins, dependent));
  return { results: results.toSorted((a, b) => changeOrder(a.change, b.change)), stopped };
}

/** The formula cells reading the cells changed, the most moved first, each with its value before and after the edit. */
export function movedLine(after: Workbook, before: () => Workbook, origins: SheetOrigin[], starts: Place[]): string {
  if (starts.length === 0) return "";
  const { results, stopped } = movedResults(after, before, origins, starts);
  if (results.length === 0) return "\n- No other formula cell reads the cells changed.";
  const more = results.length - DEPENDENTS_LISTED;
  const lines = results.slice(0, DEPENDENTS_LISTED).map((result) => movedText(after, result));
  return `\n- Formula cells that read the cells changed (${countText(results, stopped)}), before -> after the edit: ${lines.join("; ")}${more > 0 ? `; and ${more} more` : ""}.`;
}
