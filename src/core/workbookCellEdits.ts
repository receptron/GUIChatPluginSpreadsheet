// The edits that copy or move cells within the workbook: fill, sort, paste values and move.

import { cellName, areaName } from "./explainText";
import { calculatedWorkbook } from "./workbookCells";
import { isBlankStored } from "./blankStored";
import { arrayClearProblem } from "./arrayFormulaEdit";
import { cutText } from "./cutText";
import { fillProblem, filledCells } from "./fillEdit";
import { calculateWith } from "agentcalc/internal/customFunctions";
import { sortedBlocks, sortedWrites, type SortKey } from "./sortEdit";
import { sortPlan, sortedNotesOn, sortChange, type SortPlanned } from "./sortPlan";
import { pasteSpillProblem, pastedCells, type PasteSource } from "./pasteValuesEdit";
import { filteredEngineSheetsOf } from "./filteredEngineSheets";
import { destinationOf, withBlockMoved, type CellMovePlan } from "./cellMoveEdit";
import { calculateSheet } from "agentcalc/internal/index";
import type { CellBlock } from "./cellBlocks";
import type { SpreadsheetSheet, StorableCell } from "./types";
import {
  type EditState,
  type TrackedPlace,
  type TrackedSheet,
  adopt,
  areaNamed,
  cellValueOf,
  formatOf,
  insideArea,
  keepArrayFormulasOutside,
  nameOf,
  placeKey,
  rowReaching,
  sheetsOf,
  styleOf,
  writePlanned,
} from "./workbookEditState";

/** A fill: the `from` block copied across `range` (fillEdit.ts), each copy replacing the cell it lands on. */
export function applyFill(state: EditState, from: string, range: string, edit: number): string[] {
  const [source, target] = [areaNamed(state, from), areaNamed(state, range)];
  if (typeof source === "string" || typeof target === "string") return [source, target].filter((named): named is string => typeof named === "string");
  const problem = fillProblem(source.area, target.area);
  if (problem !== null) return [problem];
  const plan = { from: source.area, range: target.area, sameSheet: source.tracked === target.tracked };
  const cells = filledCells({ ...plan, source: source.tracked.sheet.data, target: target.tracked.sheet.data });
  const writes = cells.map(({ row, col, cell }) => ({
    place: { id: target.tracked.id, row, col },
    asked: { v: cellValueOf(cell) ?? "" },
    cellAfter: () => cell,
  }));
  const problems = writePlanned(state, target.tracked, writes, edit);
  if (problems.length === 0) state.changes.push(`filled ${areaName(target.area, "")} from ${areaName(source.area, "")}`);
  return problems;
}

/** Moves the call's own record of written and cleared cells on sheet `id` with the sorted rows of `area`. */
function followSort(state: EditState, id: number, area: CellBlock, order: readonly number[]): void {
  const landing = new Map(order.map((source, index) => [source, area.top + index]));
  const moved = (place: TrackedPlace): TrackedPlace =>
    place.id === id && insideArea(area, place) ? { ...place, row: landing.get(place.row) ?? place.row } : place;
  state.writes = new Map([...state.writes.values()].map((entry) => [placeKey(moved(entry.place)), { ...entry, place: moved(entry.place) }]));
  state.cleared = state.cleared.map(moved);
  state.clears = state.clears.flatMap((clear) =>
    clear.id === id
      ? sortedBlocks(clear.area, area, order).map(({ top, left, bottom, right }) => ({
          id,
          area: { sheet: clear.area.sheet, top, left, bottom, right },
          edit: clear.edit,
        }))
      : [clear],
  );
}

/** A sort: the rows of `range` reordered by `keys` (sortEdit.ts), their notes along; the cells it changed count as written. */
export function applySort(state: EditState, range: string, keys: SortKey[], edit: number): string[] {
  const named = areaNamed(state, range);
  if (typeof named === "string") return [named];
  const { tracked } = named;
  const workbook = calculatedWorkbook(sheetsOf(state), state.functions);
  const plan = sortPlan(workbook, state.sheets.indexOf(tracked), named.area, keys);
  if (typeof plan === "string") return [plan];
  moveRows(state, tracked, plan, edit);
  state.changes.push(sortChange(named.area, keys));
  return [];
}

/** Lands the rows of `plan.area` in `plan.order`, as a sort moves them, notes along; the cells it changed count as written. */
export function moveRows(state: EditState, tracked: TrackedSheet, plan: SortPlanned, edit: number): void {
  const writes = sortedWrites(tracked.sheet.data, plan.area, plan.order);
  writes.forEach(({ row, col, cell }) => {
    rowReaching(tracked.sheet, row, col)[col] = cell;
  });
  sortedNotesOn(tracked.sheet, plan);
  followSort(state, tracked.id, plan.area, plan.order);
  writes.forEach(({ row, col }) => state.writes.set(placeKey({ id: tracked.id, row, col }), { place: { id: tracked.id, row, col }, edit }));
}

/** Sheet `index` of the workbook as the edits have left it, calculated raw and as shown, for a paste of its values. */
function pasteSourceOf(state: EditState, index: number): PasteSource {
  const sheets = sheetsOf(state);
  const engineSheets = filteredEngineSheetsOf(sheets, state.functions);
  const target = engineSheets[index];
  const preferDDMMYYYY = target?.preferDDMMYYYY ?? false;
  const calculate = (skipFormatting: boolean) =>
    target === undefined
      ? { data: [], spills: [] }
      : calculateWith(state.functions, () => calculateSheet(target, engineSheets, { skipFormatting, preferDDMMYYYY }));
  const raw = calculate(true);
  return { stored: sheets[index]?.data ?? [], values: raw.data, shown: calculate(false).data, spills: raw.spills ?? [], preferDDMMYYYY };
}

/** A pasteValues: each formula of `range`, and each cell an answer spills into, replaced by its value (pasteValuesEdit.ts). */
export function applyPasteValues(state: EditState, range: string, edit: number): string[] {
  const named = areaNamed(state, range);
  if (typeof named === "string") return [named];
  const { tracked, area } = named;
  const source = pasteSourceOf(state, state.sheets.indexOf(tracked));
  const problem = arrayClearProblem(tracked.sheet.arrayFormulas, area, "paste the whole range or none of it") ?? pasteSpillProblem(source.spills, area);
  if (problem !== null) return [problem];
  const pasted = pastedCells(source, area);
  const writes = pasted.map(({ row, col, cell }) => ({ place: { id: tracked.id, row, col }, asked: { v: cellValueOf(cell) ?? "" }, cellAfter: () => cell }));
  // Dropped before the writes so they land as values; when a write conflicts the whole call is refused, so none is kept.
  keepArrayFormulasOutside(tracked.sheet, area);
  const problems = writePlanned(state, tracked, writes, edit);
  if (problems.length > 0) return problems;
  state.changes.push(`pasted values over ${areaName(area, "")}, replacing ${pasted.length} formula or spilled cell(s) with what they calculated to`);
  return [];
}

/** Where a move's `to` puts the block of `area`: one cell, or a range of the block's size, by its top-left; else why not. */
function moveTarget(state: EditState, to: string, area: CellBlock): { tracked: TrackedSheet; top: number; left: number } | string {
  const named = areaNamed(state, to);
  if (typeof named === "string") return named;
  const [height, width] = [named.area.bottom - named.area.top, named.area.right - named.area.left];
  const fits = (height === 0 && width === 0) || (height === area.bottom - area.top && width === area.right - area.left);
  if (!fits) return `"${cutText(to)}" is not where the block lands: give the one cell its top-left goes to, such as Archive!E1`;
  return { tracked: named.tracked, top: named.area.top, left: named.area.left };
}

const blocksOverlap = (a: CellBlock, b: CellBlock): boolean => a.top <= b.bottom && b.top <= a.bottom && a.left <= b.right && b.left <= a.right;

/** An earlier edit's write or clear on cells a move takes or replaces (`areas`, by sheet id), as a conflict; null when none. */
function moveConflict(state: EditState, areas: readonly { id: number; area: CellBlock }[], edit: number): string | null {
  const touches = (id: number, block: CellBlock): boolean => areas.some((taken) => taken.id === id && blocksOverlap(taken.area, block));
  const hit = [...state.writes.values()].find(({ place }) => touches(place.id, { top: place.row, left: place.col, bottom: place.row, right: place.col }));
  if (hit !== undefined)
    return `edits ${hit.edit + 1} and ${edit + 1} conflict: edit ${hit.edit + 1} writes ${cellName(nameOf(state, hit.place.id), hit.place.row, hit.place.col, "")} and edit ${edit + 1} moves over it`;
  const clear = state.clears.find(({ id, area }) => touches(id, area));
  return clear === undefined
    ? null
    : `edits ${clear.edit + 1} and ${edit + 1} conflict: edit ${clear.edit + 1} clears ${areaName(clear.area, "")} and edit ${edit + 1} moves over it`;
}

const holdsSomething = (cell: StorableCell | undefined): boolean =>
  cell !== null && cell !== undefined && (!isBlankStored(cell) || formatOf(cell) !== undefined || styleOf(cell) !== undefined);

/** Records the source cells a move emptied that held something, and are not where the block landed, as cleared. */
function recordEmptied(state: EditState, plan: CellMovePlan, ids: { from: number; to: number }, sourceBefore: SpreadsheetSheet | undefined): void {
  const destination = destinationOf(plan);
  sourceBefore?.data.slice(plan.area.top, plan.area.bottom + 1).forEach((cells, offset) =>
    cells.slice(plan.area.left, plan.area.right + 1).forEach((cell, colOffset) => {
      const place = { id: ids.from, row: plan.area.top + offset, col: plan.area.left + colOffset };
      if (holdsSomething(cell) && !(ids.from === ids.to && insideArea(destination, place))) state.cleared.push(place);
    }),
  );
}

/** Records a move's cells: those it filled at the destination as written, and both rectangles as taken, so a later
 *  write to a cell it emptied or replaced, blank or not, is a conflict. */
function recordMove(state: EditState, plan: CellMovePlan, ids: { from: number; to: number }, edit: number): void {
  const destination = destinationOf(plan);
  const target = state.sheets.find((tracked) => tracked.id === ids.to)?.sheet;
  target?.data.slice(destination.top, destination.bottom + 1).forEach((cells, offset) =>
    cells.slice(destination.left, destination.right + 1).forEach((cell, colOffset) => {
      const place = { id: ids.to, row: destination.top + offset, col: destination.left + colOffset };
      if (cell !== null) state.writes.set(placeKey(place), { place, edit });
    }),
  );
  state.clears.push({ id: ids.from, area: { sheet: nameOf(state, ids.from), ...plan.area }, edit });
  state.clears.push({ id: ids.to, area: { sheet: nameOf(state, ids.to), ...destination }, edit });
}

/** Each sheet's answers that spill over more than one cell, as the edits have left the workbook. */
const multiCellSpills = (state: EditState): CellBlock[][] =>
  calculatedWorkbook(sheetsOf(state), state.functions).spills.map((areas) =>
    areas.map(({ area }) => area).filter((area) => area.bottom > area.top || area.right > area.left),
  );

/** A move resolved against the workbook: where the block comes from and lands, and the ids of both sheets. */
interface MovePlanned {
  plan: CellMovePlan;
  ids: { from: number; to: number };
  sourceName: string;
  targetName: string;
}

/** The plan for moving `range` to `to`, or why it names no place. */
function plannedMove(state: EditState, range: string, to: string): MovePlanned | string {
  const source = areaNamed(state, range);
  if (typeof source === "string") return source;
  const target = moveTarget(state, to, source.area);
  if (typeof target === "string") return target;
  const plan = { from: state.sheets.indexOf(source.tracked), area: source.area, to: state.sheets.indexOf(target.tracked), top: target.top, left: target.left };
  return { plan, ids: { from: source.tracked.id, to: target.tracked.id }, sourceName: areaName(source.area, ""), targetName: target.tracked.sheet.name };
}

/** A move: the block cut and pasted, every reference to it following (cellMoveEdit.ts). */
export function applyMove(state: EditState, range: string, to: string, edit: number): string[] {
  const planned = plannedMove(state, range, to);
  if (typeof planned === "string") return [planned];
  const { plan, ids } = planned;
  const taken = [
    { id: ids.from, area: plan.area },
    { id: ids.to, area: destinationOf(plan) },
  ];
  const conflict = moveConflict(state, taken, edit);
  if (conflict !== null) return [conflict];
  const sheets = sheetsOf(state);
  const after = withBlockMoved(sheets, plan, multiCellSpills(state));
  if (typeof after === "string") return [after];
  adopt(state, state.sheets, after);
  recordEmptied(state, plan, ids, sheets[plan.from]);
  recordMove(state, plan, ids, edit);
  state.changes.push(`moved ${planned.sourceName} to ${areaName({ ...destinationOf(plan), sheet: planned.targetName }, "")}`);
  return [];
}
