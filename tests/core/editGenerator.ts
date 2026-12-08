// Random workbooks and random edit lists for the generated test of applyWorkbookEdits. Each edit is
// applied to the independent model (editModel.ts) as it is generated, so the model ends holding the
// workbook the edits should make, or knowing that they must be refused.

import { indexToColumn } from "../../src/engine/parser.js";
import { pick, type Random } from "../engine/seededRandom.js";
import {
  cellKey,
  formulaText,
  holdsValue,
  noteClear,
  noteWrite,
  quotedSheet,
  touched,
  type FormulaPart,
  type ModelCell,
  type ModelSheet,
  type ModelState,
} from "./editModel.js";
import type { SpreadsheetCellValue } from "../../src/core/types.js";

/** Distinct without regard to case; some need quotes in a reference, one holds an apostrophe. */
const SHEET_NAMES = ["Data", "Sales 2025", "It's", "売上", "Q1", "Rx", "Notes", "R&D", "Plan.B", "Totals"];
const ROWS = 6;
const COLUMNS = 5;
const FORMATS = ["0.0", "#,##0", "0%", "@"];
const STYLES = [{ bold: true }, { fill: "#FFF2CC", border: { bottom: "thin" } }, { italic: true, color: "teal" }];
const PAST_GRID = "XFE1";
const MISSING_SHEET = "Nowhere";
const RARE = 0.05;

const below = (random: Random, limit: number): number => Math.floor(random() * limit);
const chance = (random: Random, probability: number): boolean => random() < probability;
const a1 = (row: number, col: number): string => `${indexToColumn(col)}${row + 1}`;

function plainValue(random: Random): SpreadsheetCellValue {
  return pick<() => SpreadsheetCellValue>(random, [
    () => below(random, 100) - 20,
    () => pick(random, ["x", "Item", "it's", "10"]),
    () => chance(random, 0.5),
    () => "",
  ])();
}

/** A formula reading cells of its own sheet or another one, or text that only looks like a reference. */
function formulaParts(random: Random, state: ModelState): FormulaPart[] {
  const other = pick(random, state.sheets).id;
  const ref = a1(below(random, ROWS), below(random, COLUMNS));
  return pick<() => FormulaPart[]>(random, [
    () => [`=${ref}*2`],
    () => ["=", { sheet: other, ref }, "+1"],
    () => ["=SUM(", { sheet: other, ref: "A1:C4" }, ")"],
    () => [`=COUNTA(A1:${ref})`],
    () => [`="${quotedSheet(state.names.get(other) ?? "")}!${ref}"`],
  ])();
}

function modelCell(random: Random, state: ModelState): ModelCell {
  const v = chance(random, 0.3) ? formulaParts(random, state) : plainValue(random);
  const format = chance(random, 0.25) ? pick(random, FORMATS) : undefined;
  const style = chance(random, 0.2) ? { s: pick(random, STYLES) } : {};
  if (chance(random, 0.1)) return { f: pick(random, FORMATS), ...style };
  return { v, ...(format === undefined ? {} : { f: format }), ...style };
}

/** A random starting workbook: one to three sheets of up to ROWS × COLUMNS cells, some blank. */
export function startingModel(random: Random): ModelState {
  const names = SHEET_NAMES.toSorted(() => random() - 0.5).slice(0, 1 + below(random, 3));
  const sheets: ModelSheet[] = names.map((name, id) => ({ id, name, cells: new Map() }));
  const state: ModelState = {
    sheets,
    names: new Map(names.map((name, id) => [id, name])),
    usedNames: new Set(names.map((name) => name.toLowerCase())),
    nextId: names.length,
    writes: new Map(),
    clears: [],
    renamed: new Set(),
    refused: false,
  };
  sheets.forEach((sheet) =>
    Array.from({ length: 1 + below(random, ROWS) }, (_, row) => row).forEach((row) =>
      Array.from({ length: COLUMNS }, (_, col) => col).forEach((col) => {
        if (chance(random, 0.6)) sheet.cells.set(cellKey(row, col), modelCell(random, state));
      }),
    ),
  );
  return state;
}

/** What a tool call would send for a cell: its text and template-free value. */
const editCell = (cell: ModelCell, state: ModelState): Record<string, unknown> => ({
  ...(cell.v === undefined ? {} : { v: Array.isArray(cell.v) ? formulaText(cell.v, state.names) : cell.v }),
  ...(cell.f === undefined ? {} : { f: cell.f }),
  ...(cell.s === undefined ? {} : { s: cell.s }),
});

const merged = (existing: ModelCell | undefined, write: ModelCell): ModelCell => {
  const v = write.v ?? existing?.v;
  const f = write.f ?? existing?.f;
  const s = write.s ?? existing?.s;
  return { ...(v === undefined ? {} : { v }), ...(f === undefined ? {} : { f }), ...(s === undefined ? {} : { s }) };
};

/** A write: a value, a format, a style, or several. */
function cellWrite(random: Random, state: ModelState): ModelCell {
  const cell = modelCell(random, state);
  if (chance(random, 0.1)) return { s: pick(random, STYLES) };
  return chance(random, 0.15) ? { f: pick(random, FORMATS) } : cell.v === undefined ? { v: 1 } : cell;
}

/** Writes a block into the model from `row`, `col` of `sheet`. */
function writeBlock(state: ModelState, sheet: ModelSheet, at: { row: number; col: number }, block: (ModelCell | null)[][], edit: number): void {
  block.forEach((cells, rowOffset) =>
    cells.forEach((write, colOffset) => {
      if (write === null) return;
      const key = cellKey(at.row + rowOffset, at.col + colOffset);
      noteWrite(state, sheet.id, at.row + rowOffset, at.col + colOffset, edit);
      sheet.cells.set(key, merged(sheet.cells.get(key), write));
    }),
  );
}

const randomBlock = (random: Random, state: ModelState): (ModelCell | null)[][] =>
  Array.from({ length: 1 + below(random, 2) }, () =>
    Array.from({ length: 1 + below(random, 3) }, () => (chance(random, 0.25) ? null : cellWrite(random, state))),
  );

const blockJson = (block: (ModelCell | null)[][], state: ModelState): unknown[][] =>
  block.map((cells) => cells.map((cell) => (cell === null ? null : editCell(cell, state))));

/** The sheet an edit targets, as the edit names it; sometimes a sheet that is not there. */
function target(random: Random, state: ModelState): { sheet: ModelSheet | null; written: string } {
  if (chance(random, RARE)) return { sheet: null, written: MISSING_SHEET };
  const sheet = pick(random, state.sheets);
  return { sheet, written: sheet.name };
}

const cellText = (state: ModelState, written: string, row: number, col: number, random: Random): string =>
  written === state.sheets[0]?.name && chance(random, 0.3) ? a1(row, col) : `${quotedSheet(written)}!${a1(row, col)}`;

function setEdit(random: Random, state: ModelState, edit: number): unknown {
  const { sheet, written } = target(random, state);
  const write = cellWrite(random, state);
  const [row, col] = [below(random, ROWS + 1), below(random, COLUMNS)];
  const pastGrid = chance(random, RARE);
  const json = { op: "set", cell: pastGrid ? `${quotedSheet(written)}!${PAST_GRID}` : cellText(state, written, row, col, random), ...editCell(write, state) };
  if (sheet === null || pastGrid) state.refused = true;
  else writeBlock(state, sheet, { row, col }, [[write]], edit);
  return json;
}

function setRowsEdit(random: Random, state: ModelState, edit: number): unknown {
  const { sheet, written } = target(random, state);
  const block = randomBlock(random, state);
  const [row, col] = [below(random, ROWS), below(random, COLUMNS)];
  const json = { op: "setRows", cell: cellText(state, written, row, col, random), rows: blockJson(block, state) };
  if (sheet === null) state.refused = true;
  else writeBlock(state, sheet, { row, col }, block, edit);
  return json;
}

function clearEdit(random: Random, state: ModelState, edit: number): unknown {
  const { sheet, written } = target(random, state);
  const [top, left] = [below(random, ROWS), below(random, COLUMNS)];
  const [bottom, right] = [top + below(random, 3), left + below(random, 3)];
  const json = { op: "clear", range: `${quotedSheet(written)}!${a1(top, left)}:${a1(bottom, right)}` };
  if (sheet === null) {
    state.refused = true;
    return json;
  }
  noteClear(state, { id: sheet.id, top, left, bottom, right, edit });
  [...sheet.cells.keys()].forEach((key) => {
    const [row = 0, col = 0] = key.split(":").map(Number);
    if (top <= row && row <= bottom && left <= col && col <= right) sheet.cells.delete(key);
  });
  return json;
}

function appendEdit(random: Random, state: ModelState, edit: number): unknown {
  const { sheet, written } = target(random, state);
  const block = randomBlock(random, state);
  const json = { op: "appendRows", sheet: written, rows: blockJson(block, state) };
  if (sheet === null) {
    state.refused = true;
    return json;
  }
  const rows = [...sheet.cells.entries()].filter(([, cell]) => holdsValue(cell)).map(([key]) => Number(key.split(":")[0]));
  writeBlock(state, sheet, { row: Math.max(-1, ...rows) + 1, col: 0 }, block, edit);
  return json;
}

/** A name no sheet has ever had, or, rarely, one a sheet has now (in another case), which must be refused. */
function newName(random: Random, state: ModelState): { name: string; taken: boolean } {
  const unused = SHEET_NAMES.filter((name) => !state.usedNames.has(name.toLowerCase()));
  if (unused.length === 0 || chance(random, RARE)) return { name: pick(random, state.sheets).name.toUpperCase(), taken: true };
  return { name: pick(random, unused), taken: false };
}

function addSheetEdit(random: Random, state: ModelState, edit: number): unknown {
  const { name, taken } = newName(random, state);
  const block = chance(random, 0.5) ? randomBlock(random, state) : [];
  const json = { op: "addSheet", name, ...(block.length === 0 ? {} : { rows: blockJson(block, state) }) };
  if (taken) {
    state.refused = true;
    return json;
  }
  const sheet: ModelSheet = { id: state.nextId, name, cells: new Map() };
  state.names.set(sheet.id, name);
  state.usedNames.add(name.toLowerCase());
  state.nextId += 1;
  state.sheets.push(sheet);
  writeBlock(state, sheet, { row: 0, col: 0 }, block, edit);
  return json;
}

function renameEdit(random: Random, state: ModelState): unknown {
  const { sheet, written } = target(random, state);
  const { name, taken } = newName(random, state);
  const clash = taken && name.toLowerCase() !== written.toLowerCase();
  if (sheet === null || clash) state.refused = true;
  else {
    // The very same name is no change: nothing is rewritten, and the sheet is not touched.
    if (sheet.name !== name) {
      followSheet(state, sheet.id, (part) => ({ ...part, renamed: true }));
      state.renamed.add(sheet.id);
    }
    sheet.name = name;
    state.names.set(sheet.id, name);
    state.usedNames.add(name.toLowerCase());
  }
  return { op: "renameSheet", sheet: written, name };
}

/** Every reference the formulas make to sheet `id` replaced by `follow`, as a rename or delete rewrites them. */
function followSheet(state: ModelState, id: number, follow: (part: Exclude<FormulaPart, string>) => FormulaPart): void {
  state.sheets.forEach((sheet) =>
    sheet.cells.forEach((cell) => {
      if (Array.isArray(cell.v)) cell.v = cell.v.map((part) => (typeof part !== "string" && part.sheet === id ? follow(part) : part));
    }),
  );
}

function deleteEdit(random: Random, state: ModelState): unknown {
  const { sheet, written } = target(random, state);
  if (sheet === null || state.sheets.length === 1 || touched(state, sheet.id)) state.refused = true;
  else {
    state.sheets = state.sheets.filter((each) => each.id !== sheet.id);
    followSheet(state, sheet.id, () => "#REF!");
  }
  return { op: "deleteSheet", sheet: written };
}

type EditMaker = (random: Random, state: ModelState, edit: number) => unknown;

const MAKERS: EditMaker[] = [setEdit, setEdit, setEdit, setRowsEdit, clearEdit, appendEdit, addSheetEdit, renameEdit, deleteEdit];

/** One to six random edits, each applied to the model as it is made. */
export const randomEdits = (random: Random, state: ModelState): unknown[] =>
  Array.from({ length: 1 + below(random, 6) }, (_, edit) => pick(random, MAKERS)(random, state, edit));
