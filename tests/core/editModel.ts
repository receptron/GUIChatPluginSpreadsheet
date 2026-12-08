// An independent model of a workbook under edits, for the generated test of applyWorkbookEdits: cells
// in a map keyed by sheet identity, formulas kept as templates whose sheet references are ids and are
// written out with each sheet's name only when the workbook is built from scratch at the end. It also
// decides, by its own bookkeeping, which edit lists must be refused.

import { writtenSheetPrefix } from "../../src/engine/sheetNames.js";
import type { SpreadsheetCellValue, SpreadsheetSheet, StorableCell } from "../../src/core/types.js";

/** A piece of a formula: text as written, or a reference to a cell of a sheet known by id; `renamed`
 *  once a rename rewrote it, which writes the name quoted only where Excel needs quotes. */
export type FormulaPart = string | { sheet: number; ref: string; renamed?: boolean };

export interface ModelCell {
  v?: SpreadsheetCellValue | FormulaPart[];
  f?: string;
  s?: Record<string, unknown>;
}

export interface ModelSheet {
  id: number;
  name: string;
  cells: Map<string, ModelCell>;
}

export interface ModelState {
  sheets: ModelSheet[];
  /** Each sheet's latest name, by id, kept after a delete (whose references the delete wrote `#REF!`). */
  names: Map<number, string>;
  /** Every name any sheet has had, lower-cased: a generated name is never used twice. */
  usedNames: Set<string>;
  nextId: number;
  writes: Map<string, number>;
  clears: { id: number; top: number; left: number; bottom: number; right: number; edit: number }[];
  /** The sheets an edit renamed: deleting one in the same call is refused. */
  renamed: Set<number>;
  refused: boolean;
}

export const cellKey = (row: number, col: number): string => `${row}:${col}`;

export const quotedSheet = (name: string): string => `'${name.replaceAll("'", "''")}'`;

const prefixOf = (part: { renamed?: boolean }, name: string): string => (part.renamed === true ? writtenSheetPrefix([name]) : `${quotedSheet(name)}!`);

/** A formula template written out with the sheets' names. */
export const formulaText = (parts: FormulaPart[], names: Map<number, string>): string =>
  parts.map((part) => (typeof part === "string" ? part : `${prefixOf(part, names.get(part.sheet) ?? "")}${part.ref}`)).join("");

const storedOf = (cell: ModelCell, names: Map<number, string>): StorableCell => {
  const v = Array.isArray(cell.v) ? formulaText(cell.v, names) : cell.v;
  return { ...(v === undefined ? {} : { v }), ...(cell.f === undefined ? {} : { f: cell.f }), ...(cell.s === undefined ? {} : { s: cell.s }) };
};

/** The model's workbook, built from scratch: each sheet's rows as far as its last cell. */
export function builtWorkbook(state: ModelState): SpreadsheetSheet[] {
  return state.sheets.map(({ name, cells }) => {
    const places = [...cells.keys()].map((key) => key.split(":").map(Number));
    const height = Math.max(1, ...places.map(([row = 0]) => row + 1));
    const data: StorableCell[][] = Array.from({ length: height }, () => []);
    [...cells.entries()].forEach(([key, cell]) => {
      const [row = 0, col = 0] = key.split(":").map(Number);
      const cellsOfRow = data[row] ?? [];
      Array.from({ length: Math.max(0, col - cellsOfRow.length) }, (): StorableCell => null).forEach((blank) => cellsOfRow.push(blank));
      cellsOfRow[col] = storedOf(cell, state.names);
    });
    return { name, data };
  });
}

/** Whether a model cell holds a value, as appended rows go below the last row holding one. */
export const holdsValue = (cell: ModelCell): boolean => cell.v !== undefined && cell.v !== "";

const writeKey = (id: number, row: number, col: number): string => `${id}:${row}:${col}`;

const inside = (clear: ModelState["clears"][number], id: number, row: number, col: number): boolean =>
  clear.id === id && clear.top <= row && row <= clear.bottom && clear.left <= col && col <= clear.right;

/** Records a write by edit `edit`, refusing the state when another edit wrote or cleared the cell. */
export function noteWrite(state: ModelState, id: number, row: number, col: number, edit: number): void {
  const earlier = state.writes.get(writeKey(id, row, col));
  const cleared = state.clears.some((clear) => clear.edit !== edit && inside(clear, id, row, col));
  if ((earlier !== undefined && earlier !== edit) || cleared) state.refused = true;
  state.writes.set(writeKey(id, row, col), edit);
}

/** Records a clear by edit `edit`, refusing the state when it covers a cell another edit wrote. */
export function noteClear(state: ModelState, clear: ModelState["clears"][number]): void {
  const hit = [...state.writes.entries()].some(([key, edit]) => {
    const [id = -1, row = -1, col = -1] = key.split(":").map(Number);
    return edit !== clear.edit && inside(clear, id, row, col);
  });
  if (hit) state.refused = true;
  state.clears.push(clear);
}

/** Whether any edit wrote, cleared or renamed the sheet `id`. */
export const touched = (state: ModelState, id: number): boolean =>
  [...state.writes.keys()].some((key) => key.startsWith(`${id}:`)) || state.clears.some((clear) => clear.id === id) || state.renamed.has(id);
