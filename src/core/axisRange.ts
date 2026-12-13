// The rows or columns an edit names, as a person selects them in Excel before inserting or deleting:
// `Data!5:7` (rows 5 to 7 of Data), `B:C`, `Data!4` or `D` (one row or column, on the first sheet when
// no sheet is named). Inserting at `5:7` puts three new rows there; deleting `5:7` removes those three. Pure.

import { formulaTokens } from "agentcalc/internal/formulaTokens";
import { referenceAt, type AxisPart } from "agentcalc/internal/formulaReferenceSpans";
import type { SheetAxisChange } from "agentcalc/internal/referenceShift";
import { sameSheetName } from "agentcalc/internal/sheetNames";
import { cutText } from "./cutText";
import type { CellBlock } from "./cellBlocks";

/** Rows or columns named in an edit: the sheet as written (null for the first sheet), the first one, and how many. */
export interface AxisRange {
  sheet: string | null;
  at: number;
  count: number;
}

const EXAMPLES: Readonly<Record<SheetAxisChange["axis"], string>> = { row: "Data!5:7 or 5", column: "Data!B:C or B" };

/** `written` with a lone row or column made a span of one (`Data!5` → `Data!5:5`). */
function asSpan(written: string): string {
  const text = written.trim();
  // A sheet's name cannot hold `:`, so one anywhere is the span's own.
  return text.includes(":") ? text : `${text}:${text.slice(text.lastIndexOf("!") + 1)}`;
}

/** The rows or columns `written` names, or why it names none. */
export function axisRangeOf(written: string, axis: SheetAxisChange["axis"]): AxisRange | string {
  const tokens = formulaTokens(asSpan(written));
  const reference = referenceAt(tokens, 0);
  const problem = `"${cutText(written)}" is not ${axis === "row" ? "rows" : "columns"} such as ${EXAMPLES[axis]}`;
  if (reference === null || reference.end === null || reference.length !== tokens.length) return problem;
  const parts = [reference.start.atom, reference.end.atom];
  const along = parts.map((atom): AxisPart | undefined => (axis === "row" ? atom.row : atom.column));
  const [first, last] = along;
  if (first === undefined || last === undefined || parts.some((atom) => (axis === "row" ? atom.column : atom.row) !== undefined)) return problem;
  const sheets = [...reference.start.sheets, ...reference.end.sheets];
  if (sheets.length > 1 && sheets.some((sheet) => !sameSheetName(sheet, sheets[0] ?? sheet))) return `"${cutText(written)}" names more than one sheet`;
  const [low, high] = [Math.min(first.index, last.index), Math.max(first.index, last.index)];
  return { sheet: sheets[0] ?? null, at: low, count: high - low + 1 };
}

/** Whole rows or columns written as a range (`Data!B:B`, `Data!2:9`), by their axis; null when `written` names neither. */
export function wholeLinesOf(written: string): (AxisRange & { axis: SheetAxisChange["axis"] }) | null {
  const columns = axisRangeOf(written, "column");
  if (typeof columns !== "string") return { ...columns, axis: "column" };
  const rows = axisRangeOf(written, "row");
  return typeof rows === "string" ? null : { ...rows, axis: "row" };
}

/** The cells whole `lines` cover on a sheet holding `rows` rows at most `width` cells wide, 0-based; past its data, none. */
export function wholeLinesBlock(lines: AxisRange & { axis: SheetAxisChange["axis"] }, rows: number, width: number): CellBlock {
  const [first, last] = [lines.at - 1, lines.at + lines.count - 2];
  if (lines.axis === "column") return { top: 0, bottom: rows - 1, left: first, right: last };
  return { top: first, bottom: Math.min(last, rows - 1), left: 0, right: width - 1 };
}
