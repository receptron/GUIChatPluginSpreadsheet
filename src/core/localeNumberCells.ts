// Text typed into cells read in a workbook's number format: a cell holding a bare number in the locale's
// marks (`1.234,5` under a decimal comma) holds it as the formula language writes it (`1234.5`), so the
// engine reads it as the number. A formula, and a Text-format (`@`) cell, stay as written. Pure.

import { TEXT_FORMAT } from "agentcalc/internal/writtenEntry";
import { plainNumberText, type CsvNumberFormat } from "./csvNumbers";
import type { StorableCell } from "./types";

/** Whether `format` reads every bare number as the formula language does (a decimal point, commas or no
 *  separator between thousands), so typed text needs no rewriting. */
export const readsAsFormulaMarks = ({ decimal, thousands }: CsvNumberFormat): boolean => decimal === "." && (thousands === "," || thousands === null);

/** `text` as the formula language writes the bare number it is in `format`, or null when it is not one or is a formula. */
const formulaNumberText = (text: string, format: CsvNumberFormat): string | null => (text.startsWith("=") ? null : plainNumberText(text.trim(), format));

function localeNumberCell(cell: StorableCell, format: CsvNumberFormat): StorableCell {
  if (typeof cell === "string") return formulaNumberText(cell, format) ?? cell;
  if (cell === null || typeof cell !== "object" || typeof cell.v !== "string" || cell.f === TEXT_FORMAT) return cell;
  const plain = formulaNumberText(cell.v, format);
  return plain === null ? cell : { ...cell, v: plain };
}

/** `data` with each typed bare number in `format` written as the formula language writes it; `data` itself when
 *  `format` reads as the formula language does. A row that is not a list (a malformed sheet) is left as it is. */
export function withLocaleNumbers(data: StorableCell[][], format: CsvNumberFormat): StorableCell[][] {
  if (readsAsFormulaMarks(format)) return data;
  return data.map((row) => (Array.isArray(row) ? row.map((cell) => localeNumberCell(cell, format)) : row));
}
