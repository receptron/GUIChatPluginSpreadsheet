// The areas a formula's references read: cells, ranges, whole columns and rows, each with the sheet
// its prefix names. Text in quotes and in square brackets (a table's column) is not read. Pure.

import { EXCEL_COLUMNS, EXCEL_ROWS } from "agentcalc/internal/excelGrid";
import { sameSheetName } from "agentcalc/internal/sheetNames";
import { formulaTokens, isOther } from "agentcalc/internal/formulaTokens";
import { pastBrackets, referenceAt, type AxisPart, type FormulaReference } from "agentcalc/internal/formulaReferenceSpans";

/** A rectangle a reference reads, 0-based and inclusive; `sheet` null for the formula's own sheet. */
export interface ReferencedArea {
  sheet: string | null;
  top: number;
  left: number;
  bottom: number;
  right: number;
  /** Written as one cell (`B4`), not as a range (`B4:B4`). */
  single: boolean;
}

const lowEnd = (part: AxisPart | undefined): number => (part === undefined ? 0 : part.index - 1);
const highEnd = (part: AxisPart | undefined, last: number): number => (part === undefined ? last - 1 : part.index - 1);

/** The area of a reference; null for a 3-D span over several sheets. */
function areaOf(reference: FormulaReference): ReferencedArea | null {
  const sheets = [...reference.start.sheets, ...(reference.end?.sheets ?? [])];
  if (new Set(sheets.map((sheet) => sheet.toUpperCase())).size > 1) return null;
  const end = reference.end ?? reference.start;
  const [top, bottom] = [lowEnd(reference.start.atom.row), highEnd(end.atom.row, EXCEL_ROWS)];
  const [left, right] = [lowEnd(reference.start.atom.column), highEnd(end.atom.column, EXCEL_COLUMNS)];
  const area = { top: Math.min(top, bottom), bottom: Math.max(top, bottom), left: Math.min(left, right), right: Math.max(left, right) };
  return { sheet: sheets[0] ?? null, ...area, single: reference.end === null };
}

/** Every area `formula` reads, in the order written. */
export function referencedAreas(formula: string): ReferencedArea[] {
  const tokens = formulaTokens(formula);
  const areas: ReferencedArea[] = [];
  let index = 0;
  while (index < tokens.length) {
    const reference = isOther(tokens[index], "[") ? null : referenceAt(tokens, index);
    const area = reference === null ? null : areaOf(reference);
    if (area !== null) areas.push(area);
    index = isOther(tokens[index], "[") ? pastBrackets(tokens, index) : index + (reference?.length ?? 1);
  }
  return areas;
}

/** Whether the area holds the cell. */
export const holdsCell = (area: ReferencedArea, row: number, col: number): boolean =>
  row >= area.top && row <= area.bottom && col >= area.left && col <= area.right;

/** The areas `formula` reads, written on sheet `sheetName`: a prefix naming that sheet reads as no prefix. */
// referencedAreas returns fresh objects, so marking them in place changes nothing a caller holds.
export const areasOnSheet = (formula: string, sheetName: string): ReferencedArea[] =>
  referencedAreas(formula).map((area) => (area.sheet !== null && sameSheetName(area.sheet, sheetName) ? Object.assign(area, { sheet: null }) : area));
