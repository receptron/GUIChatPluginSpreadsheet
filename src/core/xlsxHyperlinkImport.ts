// An opened worksheet's cell hyperlinks, as SheetJS reads them onto its cells (`l.Target`: a URL, or `#Sheet!A1` for
// a place in the workbook), kept as `=HYPERLINK(target, value)` on a cell holding a value, which shows the same value
// and opens the same link in Excel and here. A link on a formula, a blank or an error, or one Excel's HYPERLINK cannot
// hold, is named instead. Pure: SheetJS's worksheet in.

import { isRecord } from "agentcalc/internal/guards";
import { parseSingleCellRef } from "agentcalc/internal/formulaRefs";
import { cutText } from "./cutText";
import { listedFew } from "./listedFew";
import type { SpreadsheetSheet, StorableCell } from "./types";

/** The most hyperlinks a sheet keeps: Excel's own limit per worksheet. */
export const MAX_XLSX_HYPERLINKS = 65_530;
/** The longest text a formula's string may hold in Excel, so the longest link target HYPERLINK takes. */
const MAX_TARGET_LENGTH = 255;
/** The longest formula Excel holds, so the longest `=HYPERLINK(…)` a link is kept as; cell text past it is not read. */
const MAX_FORMULA_LENGTH = 8_192;

export interface HyperlinkImportReport {
  /** Each sheet's cells whose links were not kept. */
  notKept: { sheet: string; cells: string[] }[];
}

interface Link {
  ref: string;
  row: number;
  col: number;
  target: string;
  /** The cell's value as a formula argument, `NUMBER` for a number (read from the cell as imported, a 1904 date
   *  moved), or null when it holds none HYPERLINK can show. */
  shown: string | null;
}

const quoted = (text: string): string => `"${text.replaceAll('"', '""')}"`;

/** `text` cut into pieces of at most MAX_TARGET_LENGTH UTF-16 units, never inside a character. */
const piecesOf = (text: string): string[] =>
  Array.from(text).reduce<string[]>((pieces, character) => {
    const last = pieces.at(-1) ?? "";
    if (pieces.length > 0 && last.length + character.length <= MAX_TARGET_LENGTH) pieces[pieces.length - 1] = last + character;
    else pieces.push(character);
    return pieces;
  }, []);

/** `text` as a formula's string: joined from pieces Excel's string limit allows. */
const joinedText = (text: string): string => (text.length <= MAX_TARGET_LENGTH ? quoted(text) : piecesOf(text).map(quoted).join("&"));

// A number's argument is the imported cell's own number: SheetJS's raw serial is not moved for a 1904 workbook.
const NUMBER = "number";

/** A stored cell's value as a formula argument: text quoted, a number or a logical as written; null otherwise. */
function argumentOf(cell: Record<string, unknown>): string | null {
  if (typeof cell["f"] === "string" && cell["f"] !== "") return null;
  const value = cell["v"];
  if (cell["t"] === "s" && typeof value === "string" && value.length <= MAX_FORMULA_LENGTH) return joinedText(value);
  if (cell["t"] === "n" && typeof value === "number" && Number.isFinite(value)) return NUMBER;
  return cell["t"] === "b" && typeof value === "boolean" ? String(value).toUpperCase() : null;
}

/** The link SheetJS read onto the cell `ref`, if any. */
function linkAt(ref: string, cell: unknown): Link | null {
  const at = parseSingleCellRef(ref);
  if (at === null || !isRecord(cell) || !isRecord(cell["l"]) || typeof cell["l"]["Target"] !== "string") return null;
  return { ref, row: at.row, col: at.col, target: cell["l"]["Target"], shown: argumentOf(cell) };
}

/** The links of a SheetJS worksheet, in the order its cells are listed. */
const linksOf = (worksheet: unknown): Link[] =>
  isRecord(worksheet) ? Object.entries(worksheet).flatMap(([ref, cell]) => (ref.startsWith("!") ? [] : (linkAt(ref, cell) ?? []))) : [];

/** Whether `link` can be kept on `data`: a value cell the sheet loaded, a target HYPERLINK holds. */
function keepable(link: Link, data: SpreadsheetSheet["data"]): boolean {
  const cell = data[link.row]?.[link.col];
  const loaded = cell !== null && cell !== undefined;
  return loaded && link.shown !== null && link.target !== "" && link.target.length <= MAX_TARGET_LENGTH;
}

/** The imported cell's number, if it holds one. */
const importedNumber = (cell: StorableCell | undefined): number | null => {
  const value = isRecord(cell) ? cell["v"] : cell;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

/** The link's value as HYPERLINK's second argument on the imported `cell`; null when it has none. */
function argumentOn(cell: StorableCell | undefined, link: Link): string | null {
  if (link.shown !== NUMBER) return link.shown;
  const number = importedNumber(cell);
  return number === null ? null : String(number);
}

/** `cell` holding `formula`, its number format and style kept. */
function linkedCell(cell: StorableCell | undefined, formula: string): StorableCell {
  return isRecord(cell) ? { ...cell, v: formula } : { v: formula };
}

/** The link's formula showing `shown`, or null when Excel could not hold it. */
function linkFormula(link: Link, shown: string | null): string | null {
  const formula = shown === null ? null : `=HYPERLINK(${quoted(link.target)},${shown})`;
  return formula === null || formula.length > MAX_FORMULA_LENGTH ? null : formula;
}

/** `sheet` with its kept links, and the cells whose links were not kept. */
function linkedSheet(sheet: SpreadsheetSheet, links: readonly Link[]): { sheet: SpreadsheetSheet; notKept: string[] } {
  const data = sheet.data.map((row) => [...row]);
  const kept = { count: 0 };
  const notKept = links.flatMap((link) => {
    const row = data[link.row] ?? [];
    const formula = linkFormula(link, argumentOn(row[link.col], link));
    if (!keepable(link, sheet.data) || formula === null || kept.count >= MAX_XLSX_HYPERLINKS) return [link.ref];
    row[link.col] = linkedCell(row[link.col], formula);
    kept.count += 1;
    return [];
  });
  return { sheet: { ...sheet, data }, notKept };
}

/** `sheets` with the hyperlinks of each one's SheetJS worksheet (`worksheets`, by sheet name), and what was not kept. */
export function withImportedHyperlinks(
  sheets: readonly SpreadsheetSheet[],
  worksheets: unknown,
): { sheets: SpreadsheetSheet[]; report: HyperlinkImportReport } {
  const report: HyperlinkImportReport = { notKept: [] };
  const linked = sheets.map((sheet) => {
    const links = linksOf(isRecord(worksheets) ? worksheets[sheet.name] : undefined);
    if (links.length === 0) return sheet;
    const result = linkedSheet(sheet, links);
    if (result.notKept.length > 0) report.notKept.push({ sheet: sheet.name, cells: result.notKept });
    return result.sheet;
  });
  return { sheets: linked, report };
}

/** The most cells the reply names before saying how many more there are. */
const LISTED_CELLS = 10;

/** "hyperlinks (…)" for the `Not kept from the file` list, or null when every link was kept. */
export function hyperlinksDropped(report: HyperlinkImportReport): string | null {
  const cells = report.notKept.flatMap(({ sheet, cells: refs }) => refs.map((ref) => `${JSON.stringify(cutText(sheet))}!${ref}`));
  return cells.length === 0 ? null : `hyperlinks on formulas, blanks, errors or past the cells loaded (${listedFew(cells, ", ", LISTED_CELLS)})`;
}
