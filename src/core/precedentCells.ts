// The input cells each asked-about result rests on, as the reply tells the agent: with their values,
// their notes (where a person wrote an input's source) and the formula cells in between.

import { NO_CUSTOM_FUNCTIONS, type CustomFunctionSet } from "agentcalc/internal/customFunctions";
import type { Place } from "./dependentCells";
import { noteAt, readCellNotes } from "./cellNotes";
import { cutJson } from "./cutText";
import { areaName, cellName, cut, kindCounts, kindOf, valueText } from "./explainText";
import { PRECEDENTS_TRACED, precedentsOf, spillLookup, type PrecedentInput, type Precedents, type RangeInput, type SpilledFrom } from "./precedentWalk";
import { calculatedAt, calculatedWorkbook, formulaIn, isBlankAt, locateCell, type NamedCell, type Workbook } from "./workbookCells";
import type { SpreadsheetSheet } from "./types";

/** How many cells one reply traces; the rest are counted. */
export const PRECEDENTS_CELLS = 5;
/** How many inputs, and formula cells between, one trace lists; the rest are counted. */
export const PRECEDENTS_LISTED = 10;
/** How many notes inside one range a trace quotes. */
export const PRECEDENT_RANGE_NOTES = 3;

const nameOf = (workbook: Workbook, place: Place, ownSheet: string): string =>
  cellName(workbook.sheets[place.sheet]?.name ?? "", place.row, place.col, ownSheet);

/** ` = 12`, or ` is blank`. */
function valuePart(workbook: Workbook, { sheet, row, col }: Place): string {
  return isBlankAt(workbook, sheet, row, col) ? " is blank" : ` = ${valueText(calculatedAt(workbook, sheet, row, col))}`;
}

/** `, its note by Ann: "Price from the 2025 list"`, or "". */
function notePart(workbook: Workbook, { sheet, row, col }: Place): string {
  const note = noteAt(readCellNotes(workbook.sheets[sheet]?.notes).notes, row, col);
  if (note === undefined) return "";
  return `, its note${note.author === undefined ? "" : ` by ${cutJson(note.author)}`}: ${cutJson(note.text)}`;
}

/** `, notes inside: B3 "…"; B5 "…"`: the first notes on the range's cells, or "". */
function rangeNotes(workbook: Workbook, input: RangeInput, ownSheet: string): string {
  const { notes } = readCellNotes(workbook.sheets[input.sheet]?.notes);
  const within = notes.filter(({ row, col }) => input.area.top <= row && row <= input.area.bottom && input.area.left <= col && col <= input.area.right);
  if (within.length === 0) return "";
  const quoted = within.slice(0, PRECEDENT_RANGE_NOTES).map((note) => `${nameOf(workbook, { sheet: input.sheet, ...note }, ownSheet)} ${cutJson(note.text)}`);
  const more = within.length > PRECEDENT_RANGE_NOTES ? `; and ${within.length - PRECEDENT_RANGE_NOTES} more` : "";
  return `, notes inside: ${quoted.join("; ")}${more}`;
}

/** `Data!A1:A10 (10 cells: 8 number, 2 blank)`, with the formula cells inside counted. */
function rangeText(workbook: Workbook, input: RangeInput, ownSheet: string): string {
  const kinds = input.values.map(({ sheet, row, col }) => kindOf(calculatedAt(workbook, sheet, row, col), isBlankAt(workbook, sheet, row, col)));
  const formulas = input.formulas === 0 ? "" : `; ${input.formulas} formula cell(s) inside, walked through`;
  const size = input.values.length + input.blanksPast + input.formulas;
  return `${areaName(input.area, ownSheet)} (${size} cells: ${kindCounts(kinds, input.blanksPast)}${formulas})`;
}

function inputText(workbook: Workbook, input: PrecedentInput, ownSheet: string): string {
  const readBy = `, read by ${nameOf(workbook, input.readBy, ownSheet)}`;
  if (input.kind === "range") return `${rangeText(workbook, input, ownSheet)}${readBy}${rangeNotes(workbook, input, ownSheet)}`;
  return `${nameOf(workbook, input.place, ownSheet)}${valuePart(workbook, input.place)}${readBy}${notePart(workbook, input.place)}`;
}

/** The first PRECEDENTS_LISTED of a list, joined, with the rest counted. */
function listed<T>(items: T[], text: (item: T) => string): string {
  const shown = items.slice(0, PRECEDENTS_LISTED).map(text).join("; ");
  return items.length > PRECEDENTS_LISTED ? `${shown}; and ${items.length - PRECEDENTS_LISTED} more` : shown;
}

/** The sentences after the head: inputs, the formula cells between, what is not followed, and any loop or stop. */
function traceText(workbook: Workbook, found: Precedents, ownSheet: string): string {
  const name = (place: Place): string => nameOf(workbook, place, ownSheet);
  const inputs =
    found.inputs.length === 0
      ? " It rests on no input cell."
      : ` It rests on ${found.inputs.length} input(s): ${listed(found.inputs, (input) => inputText(workbook, input, ownSheet))}.`;
  const between =
    found.formulas.length === 0
      ? ""
      : ` Through ${found.formulas.length} formula cell(s): ${listed(found.formulas, (place) => `${name(place)}${valuePart(workbook, place)}`)}.`;
  const dynamic =
    found.dynamic.length === 0 ? "" : ` The cells INDIRECT or OFFSET choose while calculating are not followed, in ${listed(found.dynamic, name)}.`;
  const loop = found.loop.length === 0 ? "" : ` It reads itself back through a circular reference: ${found.loop.map(name).join(" → ")}.`;
  const stopped = found.stopped ? ` The walk stopped after ${PRECEDENTS_TRACED} formula cells: inputs past them are not listed.` : "";
  return `${inputs}${between}${dynamic}${loop}${stopped}`;
}

/** `B2 = 1200, from =B1*12`, `C3 = 2, spilled from =SEQUENCE(A1) in C1`, or why there is nothing to trace. */
function headText(workbook: Workbook, place: NamedCell, spilledFrom: Place | null): string {
  const asked = cellName(place.ownSheet, place.row, place.col, "");
  const formula = formulaIn(workbook.sheets[place.sheet]?.data[place.row]?.[place.col]);
  const value = valuePart(workbook, place);
  if (formula !== null) return `${asked}${value}, from ${cut(formula)}.`;
  if (spilledFrom === null) return `${asked}${value}: it holds no formula, so it is an input itself${notePart(workbook, place)}.`;
  const source = formulaIn(workbook.sheets[spilledFrom.sheet]?.data[spilledFrom.row]?.[spilledFrom.col]) ?? "";
  return `${asked}${value}, spilled from ${cut(source)} in ${nameOf(workbook, spilledFrom, place.ownSheet)}.`;
}

/** The precedents of the cell `written` names, as sentences. */
function precedentsSentence(workbook: Workbook, spilledFrom: SpilledFrom, written: string): string {
  const place = locateCell(workbook, written);
  if (typeof place === "string") return place;
  const formula = formulaIn(workbook.sheets[place.sheet]?.data[place.row]?.[place.col]);
  const anchor = formula === null ? spilledFrom(place) : null;
  const head = headText(workbook, place, anchor);
  if (formula === null && anchor === null) return head;
  return head + traceText(workbook, precedentsOf(workbook, place, spilledFrom), place.ownSheet);
}

/** The precedents of each cell asked about, at most PRECEDENTS_CELLS of them. */
export function precedentCells(sheets: SpreadsheetSheet[], cells: string[], functions: CustomFunctionSet = NO_CUSTOM_FUNCTIONS): string[] {
  if (cells.length === 0) return [];
  const workbook = calculatedWorkbook(sheets, functions);
  const spilledFrom = spillLookup(workbook);
  const listedCells = cells.slice(0, PRECEDENTS_CELLS).map((cell) => precedentsSentence(workbook, spilledFrom, cell));
  const more = cells.length - PRECEDENTS_CELLS;
  return more > 0 ? [...listedCells, `${more} more cell(s) not traced: at most ${PRECEDENTS_CELLS} a reply.`] : listedCells;
}

/** The text a reply carries about them, or "" when none were asked about. */
export function precedentCellsNote(lines: string[]): string {
  return lines.length === 0 ? "" : `\nThe input cells the cells asked about rest on:\n${lines.map((line) => `- ${line}`).join("\n")}`;
}
