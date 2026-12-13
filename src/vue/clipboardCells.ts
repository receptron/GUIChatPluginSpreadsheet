// The cells of a table Excel or Google Sheets put on the clipboard, read from what the HTML carries beyond the shown
// text: Excel's raw number (`x:num`), logical (`x:bool`) and text (`x:str`) and its number format (`mso-number-format`,
// in the cell's class or its own style); Sheets' `data-sheets-value` and `data-sheets-numberformat`. A cell carrying
// none is read as the text paste reads its field. A Sheets formula (`data-sheets-formula`, R1C1 notation) pastes as a
// formula written for the cell it lands on, its value where it cannot be; Excel's (`x:fmla`, A1 notation relative to a
// source cell the clipboard does not name) pastes as its value. Pure.

import { csvFieldValue, csvTextValue } from "../core/csvCells";
import type { SpreadsheetCellValue } from "../core/types";
import { isRecord } from "agentcalc/internal/guards";
import { r1c1FormulaToA1, type FormulaCell } from "agentcalc/internal/r1c1Formula";
import { htmlTable, namedCharacter, styleText, type TableCell } from "./htmlTable";

/** What a pasted cell holds: a value, or one with the format it was shown in; null for an empty cell. */
export type PlacedValue = SpreadsheetCellValue | { v: SpreadsheetCellValue; f: string } | null;

/** A Sheets formula in R1C1 notation, its value, and the format it was shown in. */
interface PastedFormula {
  r1c1: string;
  value: PlacedValue;
  format: string | null;
}

/** A pasted cell's value, or a formula still to be written for the cell it lands on. */
export type PastedValue = PlacedValue | PastedFormula;

/** A pasted block's cells, and how many it covers; no cells when it covers more than the paste takes. */
export interface PastedBlock {
  rows: PastedValue[][];
  cellCount: number;
}

// Sheets' value types in `data-sheets-value`: its "1" names which key holds the value.
const SHEETS_TEXT = 2;
const SHEETS_NUMBER = 3;
const SHEETS_LOGICAL = 4;
const TEXT_FORMAT = "@";
const GENERAL = "general";
const CSS_ESCAPE = /\\(?:([\da-fA-F]{1,6})\s?|(.))/g;
const HEX = 16;
// A comment, a quoted string (each to its end when unclosed), a brace, or a run of other text: braces inside quotes
// are not rules', and a comment is no part of the sheet.
const CSS_TOKEN = /\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|[{}]|[^"'{}/]+|\//g;
const COMMENT_START = "/*";
const CLASS_NAME = /\.([\w-]+)/g;
const NUMBER_FORMAT = /mso-number-format\s*:\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^;]+))/gi;

// Excel's named formats as it writes them in `mso-number-format`, as the codes they stand for.
const NAMED_FORMATS: Readonly<Record<string, string>> = {
  "short date": "m/d/yyyy",
  "medium date": "dd-mmm-yy",
  "long date": "dddd, mmmm dd, yyyy",
  "general date": "m/d/yyyy h:mm",
  "short time": "h:mm",
  "medium time": "hh:mm AM/PM",
  "long time": "h:mm:ss AM/PM",
  percent: "0.00%",
  fixed: "0.00",
  standard: "#,##0.00",
  scientific: "0.00E+00",
};

/** CSS text with its escapes written out (`\0022` is `"`, `\,` is `,`). */
export function cssUnescaped(text: string): string {
  return text.replace(CSS_ESCAPE, (_, hex: string | undefined, char: string | undefined) =>
    hex === undefined ? (char ?? "") : namedCharacter(Number.parseInt(hex, HEX)),
  );
}

/** CSS's tokens with its comments left out. */
const cssTokens = (css: string): string[] => (css.match(CSS_TOKEN) ?? []).filter((token) => !token.startsWith(COMMENT_START));

/** The format code the last `mso-number-format` declaration names, as the cascade takes the last: null for General or an empty one, undefined when the CSS
 *  declares none, so a cell's own General still overrides its class. */
export function msoNumberFormat(css: string): string | null | undefined {
  const [, double, single, bare] = [...cssTokens(css).join("").matchAll(NUMBER_FORMAT)].at(-1) ?? [];
  const written = double ?? single ?? bare;
  if (written === undefined) return undefined;
  const format = cssUnescaped(written.trim());
  if (format === "" || format.toLowerCase() === GENERAL) return null;
  return NAMED_FORMATS[format.toLowerCase()] ?? format;
}

interface CssRule {
  selector: string;
  body: string;
}

interface RuleScan {
  rules: CssRule[];
  selector: string;
  pending: string[];
}

/** A style sheet's rules, innermost ones only (an `@media` block's rules, not the block). */
function cssRules(css: string): CssRule[] {
  const scan = cssTokens(css).reduce<RuleScan>(
    (state, token) => {
      if (token === "}") state.rules.push({ selector: state.selector, body: state.pending.join("") });
      if (token === "{" || token === "}") state.selector = token === "{" ? state.pending.join("") : "";
      if (token === "{" || token === "}") state.pending = [];
      else state.pending.push(token);
      return state;
    },
    { rules: [], selector: "", pending: [] },
  );
  return scan.rules;
}

/** The class each of a selector list's selectors ends on (`.a, td.b .c` -> a, c). */
function selectedClasses(selector: string): string[] {
  return selector.split(",").flatMap((part) => [...part.matchAll(CLASS_NAME)].slice(-1).map(([, name = ""]) => name));
}

/** Each class's number format in a `<style>` block's rules, null for a class declaring General. */
export function classFormats(css: string): Map<string, string | null> {
  return new Map(
    cssRules(css).flatMap(({ selector, body }): [string, string | null][] => {
      const format = msoNumberFormat(body);
      return format === undefined ? [] : selectedClasses(selector).map((name): [string, string | null] => [name, format]);
    }),
  );
}

/** The number format Sheets declared for the cell: null for General, undefined for none. */
function sheetsFormat(cell: TableCell): string | null | undefined {
  const pattern = jsonRecord(cell.attributes.get("data-sheets-numberformat"))?.["2"];
  if (typeof pattern !== "string") return undefined;
  return pattern === "" || pattern.toLowerCase() === GENERAL ? null : pattern;
}

/** The cell's number format: its own style's, else Sheets', else its last class's that declares one; null for General. */
function formatOf(cell: TableCell, formats: ReadonlyMap<string, string | null>): string | null {
  const own = msoNumberFormat(cell.attributes.get("style") ?? "");
  if (own !== undefined) return own;
  const sheets = sheetsFormat(cell);
  if (sheets !== undefined) return sheets;
  const classes = (cell.attributes.get("class") ?? "").split(/\s+/);
  return classes.reduce<string | null>((found, name) => (formats.has(name) ? (formats.get(name) ?? null) : found), null);
}

function jsonRecord(text: string | undefined): Record<string, unknown> | null {
  if (text === undefined) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** The value Sheets wrote for the cell, undefined when it wrote none it names. */
function sheetsValue(cell: TableCell): SpreadsheetCellValue | null | undefined {
  const written = jsonRecord(cell.attributes.get("data-sheets-value"));
  const value = written?.[String(written["1"])];
  if (written?.["1"] === SHEETS_NUMBER && typeof value === "number" && Number.isFinite(value)) return value;
  if (written?.["1"] === SHEETS_TEXT && typeof value === "string") return csvTextValue(value);
  if (written?.["1"] === SHEETS_LOGICAL && (typeof value === "number" || typeof value === "boolean")) return Boolean(value);
  return undefined;
}

const plainNumber = (text: string): number | undefined => {
  const value = text.trim() === "" ? Number.NaN : Number(text);
  return Number.isFinite(value) ? value : undefined;
};

/** The value Excel wrote for the cell, undefined when it wrote none. */
function excelValue(cell: TableCell): SpreadsheetCellValue | null | undefined {
  const { attributes, text } = cell;
  const logical = attributes.get("x:bool")?.toUpperCase();
  if (logical === "TRUE" || logical === "FALSE") return logical === "TRUE";
  const number = attributes.get("x:num");
  if (number !== undefined) return plainNumber(number === "" ? text : number);
  const str = attributes.get("x:str");
  return str === undefined ? undefined : csvTextValue(str === "" ? text : str);
}

/** The value a cell shows: what Sheets or Excel wrote, else its shown text read as the text paste reads it; a number
 *  shown in a format other than General carries it; a cell formatted as text keeps its shown text. */
function shownValueOf(cell: TableCell, format: string | null): PlacedValue {
  if (format === TEXT_FORMAT) return csvTextValue(cell.text);
  const value = sheetsValue(cell) ?? excelValue(cell) ?? csvFieldValue(cell.text);
  return typeof value === "number" && format !== null ? { v: value, f: format } : value;
}

/** The value a cell pastes, or its Sheets formula with that value beside it. */
export function pastedValueOf(cell: TableCell, formats: ReadonlyMap<string, string | null>): PastedValue {
  const format = formatOf(cell, formats);
  const value = shownValueOf(cell, format);
  const r1c1 = cell.attributes.get("data-sheets-formula");
  return r1c1?.startsWith("=") ? { r1c1, value, format } : value;
}

const isPastedFormula = (value: PastedValue): value is PastedFormula => typeof value === "object" && value !== null && "r1c1" in value;

/** What a pasted value leaves in the cell `at`: a Sheets formula written for that cell, in its format, or its value when
 *  it writes a reference no cell holds. */
export function placedValue(value: PastedValue, at: FormulaCell): PlacedValue {
  if (!isPastedFormula(value)) return value;
  const a1 = r1c1FormulaToA1(value.r1c1, at);
  if (a1 === null) return value.value;
  return value.format === null ? a1 : { v: a1, f: value.format };
}

/** The block a clipboard's HTML pastes, or null when it holds no table alone; its cells are left out when the block
 *  covers more than `maxCells`. */
export function clipboardBlock(html: string, maxCells: number): PastedBlock | null {
  const table = htmlTable(html, maxCells);
  if (table === null) return null;
  const cellCount = table.width * table.height;
  if (cellCount > maxCells) return { rows: [], cellCount };
  const formats = classFormats(styleText(html));
  const rows = Array.from({ length: table.height }, (): PastedValue[] => Array.from({ length: table.width }, () => null));
  table.cells.forEach(({ row, col, cell }) => {
    const cells = rows[row];
    if (cells) cells[col] = pastedValueOf(cell, formats);
  });
  return { rows, cellCount };
}
