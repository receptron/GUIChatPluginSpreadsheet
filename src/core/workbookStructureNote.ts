// The workbook's structure as the reply writes it: a line per sheet with its cells by role as ranges,
// then the links between sheets, the circular references and the formulas whose reads are known only
// when calculated. Every list is capped and the rest counted; sheets past a length are counted.

import { blockSize, cellBlocks, type CellBlock } from "./cellBlocks";
import { readCellNotes, noteAt } from "./cellNotes";
import type { Place } from "./dependentCells";
import { areaName, cellName, cut } from "./explainText";
import { listedFew } from "./listedFew";
import { runningTotals } from "../engine/runningTotals";
import type { Workbook } from "./workbookCells";
import type { CellRole, SheetLink, SheetStructure, WorkbookStructure } from "./workbookStructure";

/** The note stops adding sheets past this many characters; the first sheet is always written. */
export const STRUCTURE_CHAR_LIMIT = 4000;
/** How many ranges of one role a sheet's line lists; the rest are counted. */
export const STRUCTURE_BLOCKS_LISTED = 8;
/** How many notes on inputs a sheet's line quotes. */
export const STRUCTURE_NOTES_LISTED = 5;
/** How many links, looped cells or dynamic formulas are listed; the rest are counted. */
export const STRUCTURE_ITEMS_LISTED = 20;

const ROLE_NAMES: [CellRole, string][] = [
  ["input", "inputs"],
  ["calculation", "calculations"],
  ["output", "outputs"],
  ["unused", "unused constants"],
  ["label", "labels"],
];

const sheetName = (workbook: Workbook, sheet: number): string => workbook.sheets[sheet]?.name ?? "";

const placeName = (workbook: Workbook, { sheet, row, col }: Place): string => cellName(sheetName(workbook, sheet), row, col, "");

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? "" : "s"}`;

/** `B1:B2, D4 (3 cells)`, the ranges past the cap counted. */
function blocksText(workbook: Workbook, sheet: number, places: Place[]): string {
  const blocks: CellBlock[] = cellBlocks(places);
  const name = sheetName(workbook, sheet);
  const listed = blocks.slice(0, STRUCTURE_BLOCKS_LISTED).map((block) => areaName({ sheet: name, ...block }, name));
  const more = blocks.length - listed.length;
  const rest = more > 0 ? `, and ${plural(more, "more range")} (${blocks.slice(listed.length).reduce((sum, block) => sum + blockSize(block), 0)} cells)` : "";
  return `${listed.join(", ")}${rest} (${plural(places.length, "cell")})`;
}

/** The notes on a sheet's inputs: ` Notes on inputs: B1 "units sold".` */
function inputNotes(workbook: Workbook, sheet: number, inputs: Place[]): string {
  const { notes } = readCellNotes(workbook.sheets[sheet]?.notes);
  const quoted = inputs.flatMap(({ row, col }) => {
    const note = noteAt(notes, row, col);
    return note === undefined ? [] : [`${cellName("", row, col, "")} "${cut(note.text)}"`];
  });
  if (quoted.length === 0) return "";
  return ` Notes on inputs: ${listedFew(quoted, "; ", STRUCTURE_NOTES_LISTED, (more) => `; and ${more} more`)}.`;
}

/** One sheet's line. */
function sheetLine(workbook: Workbook, { sheet, roles }: SheetStructure): string {
  const parts = ROLE_NAMES.filter(([role]) => roles[role].length > 0).map(([role, name]) => `${name} ${blocksText(workbook, sheet, roles[role])}`);
  const rawData = roles.input.length + roles.calculation.length + roles.output.length === 0 && roles.unused.length > 0;
  const body = parts.length === 0 ? "no cells hold anything" : parts.join("; ");
  const raw = rawData ? "; no formula reads this sheet or stands on it, so it looks like raw data" : "";
  return `\n- Sheet "${cut(sheetName(workbook, sheet))}": ${body}${raw}.${inputNotes(workbook, sheet, roles.input)}`;
}

/** Sheet lines while they fit under STRUCTURE_CHAR_LIMIT, the first always; the rest counted. */
function sheetLines(workbook: Workbook, sheets: SheetStructure[]): string {
  const lines = sheets.map((sheet) => sheetLine(workbook, sheet));
  const fitting = runningTotals(lines.map((line) => line.length)).findIndex((end) => end > STRUCTURE_CHAR_LIMIT);
  const shown = lines.slice(0, fitting < 0 ? lines.length : Math.max(1, fitting));
  const left = lines.length - shown.length;
  return shown.join("") + (left > 0 ? `\n- And ${plural(left, "more sheet")}, past the length a reply allows; ask for them by name.` : "");
}

const linkText = (workbook: Workbook, { from, to, formulas }: SheetLink): string =>
  `${cut(sheetName(workbook, from))} -> ${cut(sheetName(workbook, to))} (${plural(formulas, "formula")})`;

/** The links between sheets and the order they allow. */
function linksLine(workbook: Workbook, { links, order }: WorkbookStructure): string {
  if (workbook.sheets.length < 2) return "";
  if (links.length === 0) return "\n- No formula reads another sheet.";
  const listed = listedFew(
    links.map((link) => linkText(workbook, link)),
    "; ",
    STRUCTURE_ITEMS_LISTED,
    (more) => `; and ${more} more`,
  );
  const ordered =
    order === null
      ? "Sheets read each other, so there is no order from inputs to outputs."
      : `From inputs to outputs: ${order.map((sheet) => cut(sheetName(workbook, sheet))).join(", ")}.`;
  return `\n- Links between sheets (sheet read -> sheet reading it): ${listed}. ${ordered}`;
}

/** A line listing places, or "" for none. */
function placesLine(workbook: Workbook, places: Place[], head: string): string {
  if (places.length === 0) return "";
  const names = places.map((place) => placeName(workbook, place));
  return `\n- ${head} (${places.length}): ${listedFew(names, ", ", STRUCTURE_ITEMS_LISTED, (more) => `, and ${more} more`)}.`;
}

const DYNAMIC_HEAD =
  "Formulas calling INDIRECT or OFFSET, whose reads are known only when calculated and are not counted here, so a cell only they read shows as unused or as an output";

/** The reply's account of the structure, or "" when none was asked for. */
export function workbookStructureNote(workbook: Workbook, structure: WorkbookStructure | null, unknownSheets: readonly string[]): string {
  const unknown = unknownSheets.length === 0 ? "" : `\n- No sheet is named ${unknownSheets.map((name) => `"${cut(name)}"`).join(", ")}.`;
  if (structure === null) return unknown === "" ? "" : `\nWorkbook structure:${unknown}`;
  const dynamic = structure.sheets.flatMap((sheet) => sheet.dynamic);
  const loops = placesLine(workbook, structure.looped, "Formula cells on a circular reference");
  return `\nWorkbook structure (each non-blank cell as an input, a calculation, an output, an unused constant or a label; the workbook is not changed):${sheetLines(workbook, structure.sheets)}${linksLine(workbook, structure)}${loops}${placesLine(workbook, dynamic, DYNAMIC_HEAD)}${unknown}`;
}
