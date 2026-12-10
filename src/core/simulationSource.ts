// The numbers a simulation input draws from when it names a range: the range's calculated numbers in
// reading order, row by row, as numpy's `choice` takes a flattened array. They are read once, from the
// workbook as it stands, before any trial writes an input.

import { MAX_RANGE_CELLS, parseRange } from "./rangeValues";
import { cut } from "./explainText";
import { sheetIndex, type Workbook } from "./workbookCells";

const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** The whole numbers from `first` to `last`, both included. */
const span = (first: number, last: number): number[] => Array.from({ length: Math.max(0, last - first + 1) }, (_slot, offset) => first + offset);

/** The numbers among calculated rows, within the rectangle's rows and columns, row by row. */
function numbersWithin(rows: unknown[][], first: number, last: number, columns: [number, number]): number[] {
  return span(first, Math.min(last, rows.length - 1)).flatMap((row) => {
    const values = rows[row] ?? [];
    return span(columns[0], Math.min(columns[1], values.length - 1))
      .map((col) => values[col])
      .filter(isFiniteNumber);
  });
}

/** The numbers of the range `written` names, or the sentence saying why it gives none. */
export function sourceNumbers(workbook: Workbook, written: string): number[] | string {
  const place = parseRange(written);
  if (place === null) return `"${cut(written)}" is not a range such as Data!C2:C500`;
  const cells = (place.endRow - place.startRow + 1) * (place.endCol - place.startCol + 1);
  if (cells > MAX_RANGE_CELLS) return `"${cut(written)}" has ${cells} cells; a source may have at most ${MAX_RANGE_CELLS}`;
  const sheet = place.sheetName === null ? 0 : sheetIndex(workbook, place.sheetName);
  const rows = workbook.calculated[sheet];
  if (sheet < 0 || rows === undefined) return `${cut(written)}: the workbook has no sheet named "${cut(place.sheetName ?? "")}"`;
  const numbers = numbersWithin(rows, place.startRow, place.endRow, [place.startCol, place.endCol]);
  return numbers.length > 0 ? numbers : `${cut(written)} holds no number to draw from`;
}
