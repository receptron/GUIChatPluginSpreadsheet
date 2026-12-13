// What a reply to an edit says: what changed, the recalculated value of each cell written, and the
// formula cells the change moved, each with its value before and after. An agent edits so as not to
// resend the workbook; without this it would have to read the whole file back, and keep the old one,
// to learn what its edit did.

import type { CustomFunctionSet } from "agentcalc/internal/customFunctions";
import type { Place } from "./dependentCells";
import { movedLine } from "./movedResults";
import { cellName, cut, valueText } from "./explainText";
import { listedFew } from "./listedFew";
import { calculatedAt, calculatedWorkbook, formulaIn, sheetIndex, type Workbook } from "./workbookCells";
import type { EditedCell, WorkbookEditResult } from "./workbookEdits";

/** How many written cells a reply lists with their values; the rest are counted. */
export const EDITED_CELLS_LISTED = 10;
/** How many changes other than cell writes (clears, sheets added, renamed, deleted) a reply lists; the rest are counted. */
export const EDIT_CHANGES_LISTED = 10;

/** The edited cells as places of the calculated workbook. */
const placesOf = (workbook: Workbook, cells: EditedCell[]): Place[] =>
  cells.map((cell) => ({ sheet: sheetIndex(workbook, cell.sheet), row: cell.row, col: cell.col })).filter((place) => place.sheet >= 0);

/** One written cell: `Data!B2 = 5`, or `Data!C2 = 10, from =B2*2`. */
function writtenText(workbook: Workbook, { sheet, row, col }: Place): string {
  const name = cellName(workbook.sheets[sheet]?.name ?? "", row, col, "");
  const formula = formulaIn(workbook.sheets[sheet]?.data[row]?.[col]);
  const value = valueText(calculatedAt(workbook, sheet, row, col));
  return formula === null ? `${name} = ${value}` : `${name} = ${value}, from ${cut(formula)}`;
}

/** The first `limit` items as text, saying how many more there are; only those are written out. */
function listed<T>(items: T[], limit: number, text: (item: T) => string): string {
  const more = items.length - limit;
  return `${items.slice(0, limit).map(text).join("; ")}${more > 0 ? `; and ${more} more` : ""}`;
}

/** The written cells with their recalculated values, or "" when none was written. */
function writtenLine(workbook: Workbook, written: Place[]): string {
  if (written.length === 0) return "";
  const lines = listed(written, EDITED_CELLS_LISTED, (place) => writtenText(workbook, place));
  return `\n- Cells written (${written.length}), recalculated: ${lines}.`;
}

/** The changes other than cell writes, one line each, at most EDIT_CHANGES_LISTED of them. */
function changesText(changes: string[]): string {
  const lines = changes.map((change) => `\n- ${change[0]?.toUpperCase() ?? ""}${change.slice(1)}.`);
  return listedFew(lines, "", EDIT_CHANGES_LISTED, (more) => `\n- And ${more} more change(s).`);
}

/** The custom functions of the workbook after the edits and before them: a deleted sheet may have held some. */
export interface EditFunctions {
  after: CustomFunctionSet;
  before: CustomFunctionSet;
}

/** The reply's account of an edit: what changed, and what it moved from what to what. */
export function editNote(result: WorkbookEditResult, functions: EditFunctions): string {
  const workbook = calculatedWorkbook(result.sheets, functions.after);
  const written = placesOf(workbook, result.written);
  const changed = [...written, ...placesOf(workbook, result.cleared)];
  const changes = changesText(result.changes);
  const before = (): Workbook => calculatedWorkbook(result.before, functions.before);
  return `\nWhat the edits changed:${changes}${writtenLine(workbook, written)}${movedLine(workbook, before, result.origins, changed)}`;
}
