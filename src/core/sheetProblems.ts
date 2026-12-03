// Why a sheet in a tool call is not one the View can show. The View shows only
// what `isSheet` accepts, so a call that passed with anything else would be
// answered "Created" beside a card that cannot display it.

import { isRecord } from "../engine/guards";
import { indexToColumn } from "../engine/parser";
import { isStorableCell, withHolesAsNull } from "./sheetGuards";

const MAX_SHOWN_CHARACTERS = 40;

const shown = (value: string | number | boolean): string => {
  const text = typeof value === "string" ? JSON.stringify(value) : String(value);
  return text.length > MAX_SHOWN_CHARACTERS ? `${text.slice(0, MAX_SHOWN_CHARACTERS)}…` : text;
};

const kindOf = (value: unknown): string => {
  if (value === null) return "null";
  if (value === undefined) return "missing";
  if (Array.isArray(value)) return "an array";
  if (isRecord(value)) return "an object";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return `${typeof value} ${shown(value)}`;
  return `a ${typeof value}`;
};

const rowProblem = (row: unknown, rowIndex: number): string | null => {
  if (!Array.isArray(row)) return `row ${rowIndex + 1} is ${kindOf(row)}, not an array of cells (write an empty row as [])`;
  const cellIndex = withHolesAsNull(row).findIndex((cell) => !isStorableCell(cell));
  if (cellIndex < 0) return null;
  return `cell ${indexToColumn(cellIndex)}${rowIndex + 1} is ${kindOf(row[cellIndex])}, not { v: value }, a value or null`;
};

const dataProblem = (data: unknown): string | null => {
  if (!Array.isArray(data)) return `data is ${kindOf(data)}, not an array of rows`;
  if (data.length === 0) return "data has no rows";
  return withHolesAsNull(data).reduce<string | null>((found, row, rowIndex) => found ?? rowProblem(row, rowIndex), null);
};

/** The first thing wrong with the sheet at `position` (0-based) of a tool call, or null. */
export function sheetProblem(sheet: unknown, position: number): string | null {
  if (!isRecord(sheet)) return `sheet ${position + 1} is ${kindOf(sheet)}, not { name, data }`;
  const name = sheet["name"];
  if (typeof name !== "string" || name === "") return `sheet ${position + 1} has no name`;
  const problem = dataProblem(sheet["data"]);
  return problem === null ? null : `sheet "${name}": ${problem}`;
}
