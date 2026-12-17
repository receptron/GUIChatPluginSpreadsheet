// A text cell's runs (cellRuns.ts) written into a worksheet part as an inline rich string (ECMA-376 §18.4: `<is>`, one
// `<r>` per run). A run with font parts of its own gets a whole font (`<rPr>`): the cell's font with the run's parts
// laid over it, since Excel reads a run's font as complete; a run in the cell's own font gets none. A run's text is
// written as ST_Xstring, so a character XML cannot hold, or text that reads as a code, opens as itself. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { indexToColumn } from "agentcalc/internal/parser";
import { joinedText, readCellRuns, runParts, type CellRun } from "../core/cellRuns";
import { readCellStyle, type CellStyle } from "../core/cellStyle";
import { xmlText } from "../core/odsXml";
import { CODE_LOOKAHEAD, encodedCharacters } from "../core/xmlCodedCharacters";
import { fontPartsXml } from "./xlsxStyles";
import { holdsFormula, plainInlineStringXml, type PlainTextCell } from "./xlsxCodedText";

const CELL = /<c r="([A-Z]+\d+)"([^>]*?)(\/>|>[\s\S]*?<\/c>)/g;
const TYPE_ATTRIBUTE = /\s+t="[^"]*"/;
// A dynamic array formula's cell metadata, which a cell written as text no longer has.
const ARRAY_METADATA = /\s+cm="[^"]*"/;

/** One run as `<r>`: its font laid over the cell's when it sets parts of its own, and its text, coded against the
 *  text of the runs after it (`following`), with its spaces kept. */
function runXml(run: CellRun, cellFont: CellStyle, following: string): string {
  const font = run.s === undefined ? "" : `<rPr>${fontPartsXml({ ...cellFont, ...run.s }, "rFont")}</rPr>`;
  return `<r>${font}<t xml:space="preserve">${xmlText(encodedCharacters(run.t, following))}</t></r>`;
}

/** The run text after each run's end, as far as a code there could reach. */
function followingTexts(runs: readonly CellRun[]): string[] {
  const joined = runs.map((run) => run.t).join("");
  const ends = runs.reduce<number[]>((places, run) => {
    places.push((places.at(-1) ?? 0) + run.t.length);
    return places;
  }, []);
  return ends.map((end) => joined.slice(end, end + CODE_LOOKAHEAD));
}

/** A cell's runs as the `<is>` element of an inline string; null once its runs pass `room` characters, which is checked
 *  run by run so a cell of very many runs stops before its markup is built whole. */
export function inlineStringXml(runs: readonly CellRun[], cellStyle: CellStyle | null, room = Number.POSITIVE_INFINITY): string | null {
  const following = followingTexts(runs);
  const cellFont = runParts(cellStyle);
  const budget = { left: room - "<is></is>".length };
  const parts: string[] = [];
  const fits = runs.every((run, index) => {
    const xml = runXml(run, cellFont, following[index] ?? "");
    budget.left -= xml.length;
    parts.push(xml);
    return budget.left >= 0;
  });
  return fits && budget.left >= 0 ? `<is>${parts.join("")}</is>` : null;
}

/** The text the SheetJS cell written at `ref` holds as plain text, which an inline string can stand for: a string cell, or
 *  one whose formula is that text as a literal (`="007"`, written as a one-cell array); undefined for a number, another
 *  formula, an array formula over more cells, or none. */
export function plainTextOf(written: unknown, ref: string): string | undefined {
  if (!isRecord(written) || written["t"] !== "s" || typeof written["v"] !== "string") return undefined;
  if (written["F"] !== undefined && written["F"] !== ref) return undefined;
  const formula = written["f"];
  return formula === undefined || formula === `"${written["v"].replaceAll('"', '""')}"` ? written["v"] : undefined;
}

/** A text cell's runs and its style, from which its inline string is written. */
export interface RichTextCell {
  readonly runs: readonly CellRun[];
  readonly style: CellStyle | null;
}

/** A worksheet part's most characters once its rich text cells are written as inline strings, kept well under the
 *  longest string a JavaScript engine builds (V8's is about 2^29), so a sheet of many cells sharing long runs still downloads. */
export const MAX_WORKSHEET_XML_CHARACTERS = 256_000_000;

/** Each cell of `data` with runs to draw, by A1 address. Given the written sheet's plain text by address
 *  (`writtenText`), a cell written otherwise (a number, a formula, a table header made unique) keeps how it is written. */
export function sheetRunsXml(data: readonly (readonly unknown[])[], writtenText?: (ref: string) => string | undefined): ReadonlyMap<string, RichTextCell> {
  const entries = data.flatMap((row, rowIndex) =>
    (Array.isArray(row) ? row : []).flatMap((cell: unknown, col): [string, RichTextCell][] => {
      const { runs } = readCellRuns(cell);
      const ref = `${indexToColumn(col)}${rowIndex + 1}`;
      if (runs === null || !isRecord(cell) || (writtenText !== undefined && writtenText(ref) !== joinedText(runs))) return [];
      return [[ref, { runs, style: readCellStyle(cell["s"]).style }]];
    }),
  );
  return new Map(entries);
}

/** A cell written as an inline string: rich text, or plain text that reads as a code (xlsxCodedText.ts). */
export type InlineCell = RichTextCell | PlainTextCell;

/** A cell's `<is>` element; null when it would pass `room` characters. */
function inlineXml(cell: InlineCell, room: number): string | null {
  if ("runs" in cell) return inlineStringXml(cell.runs, cell.style, room);
  const inline = plainInlineStringXml(cell.text);
  return inline.length <= room ? inline : null;
}

/** A cell's markup written as an inline string, its format kept and its array metadata dropped; null when that markup
 *  would pass `room` characters. */
function inlineCellXml(ref: string, attributes: string, cell: InlineCell, room: number): string | null {
  const open = `<c r="${ref}"${attributes.replace(TYPE_ATTRIBUTE, "").replace(ARRAY_METADATA, "")} t="inlineStr">`;
  const inline = inlineXml(cell, room - open.length - "</c>".length);
  return inline === null ? null : `${open}${inline}</c>`;
}

/** `sheetXml` with each cell `cells` names written as an inline string, in sheet order while the characters they add fit
 *  in `room`; from the first that does not, the cells keep their plain text. */
export function withRunsXml(sheetXml: string, cells: ReadonlyMap<string, InlineCell>, room = MAX_WORKSHEET_XML_CHARACTERS - sheetXml.length): string {
  if (cells.size === 0) return sheetXml;
  const budget = { left: room };
  return sheetXml.replace(CELL, (whole, ref: string, attributes: string) => {
    const cell = cells.get(ref);
    if (cell === undefined || budget.left < 0 || (!("runs" in cell) && holdsFormula(whole))) return whole;
    const inline = inlineCellXml(ref, attributes, cell, budget.left + whole.length);
    budget.left = inline === null ? -1 : budget.left - (inline.length - whole.length);
    return inline ?? whole;
  });
}
