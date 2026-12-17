// One worksheet cell, as the Excel download builds it (a SheetJS cell: typed value, number format, stored formula), as
// an OpenDocument table cell: its value typed as LibreOffice types it, its formula in OpenFormula (odsFormulaWrite.ts),
// and the data style its format has (odsNumberStyle.ts). Pure.

import { odsCellFormula } from "./odsFormulaWrite";
import { odsNumberStyle, type OdsValueType } from "./odsNumberStyle";
import { xmlText } from "./odsXml";

/** A SheetJS cell as the Excel download writes it (xlsxCells.ts). */
export interface WrittenCell {
  t: string;
  v?: unknown;
  f?: string;
  z?: unknown;
  /** A number as its format shows it, for the cell's paragraph. */
  w?: unknown;
}

/** What writing a cell met that the reply names: functions LibreOffice lacks, and a formula kept as its value. */
export interface CellNotes {
  lacking: string[];
  keptAsValue: boolean;
  /** Whether the cell's number format has no ODS style, so it shows in General. */
  general: boolean;
}

/** A cell's attributes and content, without its element. */
export interface OdsCell {
  attributes: string;
  content: string;
  /** The format code whose data style the cell takes, or null for none. */
  format: string | null;
  /** Whether its formula must be an array formula (over itself) to mean what it means in Excel 365. */
  asArray: boolean;
  notes: CellNotes;
}

// The error codes SheetJS gives an .xlsx error cell (MS-XLS BErr), by the code.
const ERROR_TEXTS: Readonly<Record<number, string>> = { 0: "#NULL!", 7: "#DIV/0!", 15: "#VALUE!", 23: "#REF!", 29: "#NAME?", 36: "#NUM!", 42: "#N/A" };
const EPOCH_MS = Date.UTC(1899, 11, 30);
const MS_PER_DAY = 86_400_000;
const MS_PER_SECOND = 1_000;
const SECONDS_PER_HOUR = 3_600;
const SECONDS_PER_MINUTE = 60;
const TWO_DIGITS = 2;
const SPACE_RUN = / {2,}/g;

const pad = (value: number): string => String(value).padStart(TWO_DIGITS, "0");

/** A serial as `office:date-value`, counting days from 1899-12-30 as odsDate.ts reads it back; the time left out at midnight. */
export function odsDateValue(serial: number): string {
  const date = new Date(EPOCH_MS + Math.round(serial * MS_PER_DAY));
  const day = `${String(date.getUTCFullYear()).padStart(4, "0")}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  const ms = date.getUTCMilliseconds();
  const seconds = `${pad(date.getUTCSeconds())}${ms === 0 ? "" : `.${String(ms).padStart(3, "0")}`}`;
  const midnight = date.getUTCHours() === 0 && date.getUTCMinutes() === 0 && date.getUTCSeconds() === 0 && ms === 0;
  return midnight ? day : `${day}T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${seconds}`;
}

/** A serial's time as `office:time-value`, an ISO 8601 duration counting hours past a day: `PT36H00M00S`. */
export function odsTimeValue(serial: number): string {
  const totalMs = Math.round(serial * MS_PER_DAY);
  const totalSeconds = Math.floor(totalMs / MS_PER_SECOND);
  const ms = totalMs - totalSeconds * MS_PER_SECOND;
  const hours = Math.floor(totalSeconds / SECONDS_PER_HOUR);
  const minutes = Math.floor((totalSeconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  const seconds = totalSeconds % SECONDS_PER_MINUTE;
  return `PT${pad(hours)}H${pad(minutes)}M${pad(seconds)}${ms === 0 ? "" : `.${String(ms).padStart(3, "0")}`}S`;
}

/** One line of text as a paragraph's content: spaces past the first of a run, a leading space and tabs as ODF marks them.
 *  A trailing space is marked too, which ODF allows plain but SheetJS's reader, and so the import, trims. */
function lineContent(line: string): string {
  const escaped = xmlText(line).replaceAll("\r", "&#13;").replaceAll("\t", "<text:tab/>");
  const runs = escaped.replace(SPACE_RUN, (run) => ` <text:s text:c="${run.length - 1}"/>`);
  const led = runs.startsWith(" ") ? `<text:s/>${runs.slice(1)}` : runs;
  return led.endsWith(" ") ? `${led.slice(0, -1)}<text:s/>` : led;
}

/** `text` as the paragraphs of a cell, a paragraph to a line. */
export const odsParagraphs = (text: string): string =>
  text
    .split(/\r?\n/)
    .map((line) => `<text:p>${lineContent(line)}</text:p>`)
    .join("");

/** The attributes typing a number in a cell whose style has `valueType`. */
function numberValue(value: number, valueType: OdsValueType): string {
  if (valueType === "date" && value >= 0) return `office:value-type="date" office:date-value="${odsDateValue(value)}"`;
  if (valueType === "time" && value >= 0) return `office:value-type="time" office:time-value="${odsTimeValue(value)}"`;
  return `office:value-type="${valueType === "percentage" ? "percentage" : "float"}" office:value="${value}"`;
}

/** A cell's value attributes and content, from its SheetJS type. */
function typedValue(cell: WrittenCell, valueType: OdsValueType): { attributes: string; content: string } {
  if (cell.t === "n" && typeof cell.v === "number")
    return { attributes: numberValue(cell.v, valueType), content: odsParagraphs(typeof cell.w === "string" ? cell.w : String(cell.v)) };
  if (cell.t === "b")
    return { attributes: `office:value-type="boolean" office:boolean-value="${cell.v === true}"`, content: odsParagraphs(cell.v === true ? "TRUE" : "FALSE") };
  if (cell.t === "e") return { attributes: `office:value-type="string" office:string-value=""`, content: odsParagraphs(errorText(cell)) };
  const text = typeof cell.v === "string" ? cell.v : "";
  return { attributes: `office:value-type="string"`, content: text === "" ? "" : odsParagraphs(text) };
}

const errorText = (cell: WrittenCell): string => (typeof cell.v === "number" ? (ERROR_TEXTS[cell.v] ?? "#VALUE!") : "#VALUE!");

/** The formula a cell is written with: its own in OpenFormula; else, for an error (its own value, or that of a formula
 *  OpenFormula cannot hold), the error constant as LibreOffice writes one (but in an array formula's block, whose answer
 *  it is); or none. */
function formulaOf(
  cell: WrittenCell,
  sheetName: string,
  inArray: boolean,
): { formula: string | null; lacking: string[]; keptAsValue: boolean; intersects: boolean } {
  const none = { lacking: [], keptAsValue: false, intersects: false };
  const valueFormula = cell.t === "e" && !inArray ? `of:=${errorText(cell)}` : null;
  if (cell.f === undefined) return { ...none, formula: valueFormula };
  const written = odsCellFormula(cell.f, sheetName);
  return written === null ? { ...none, formula: valueFormula, keptAsValue: true } : { ...written, keptAsValue: false };
}

/** `cell` on the sheet named `sheetName` as an ODS cell; `inArray` when an array formula's answer covers it. */
export function odsCell(cell: WrittenCell, sheetName: string, inArray = false): OdsCell {
  const code = typeof cell.z === "string" ? cell.z : "";
  const style = code === "" ? null : odsNumberStyle(code);
  const { formula, lacking, keptAsValue, intersects } = formulaOf(cell, sheetName, inArray);
  const value = typedValue(cell, style?.valueType ?? "float");
  const formulaAttribute = formula === null ? "" : `table:formula="${xmlText(formula)}" `;
  const general = code !== "" && style === null && code.toUpperCase() !== "GENERAL" && cell.t === "n";
  const attributes = `${formulaAttribute}${value.attributes}`;
  return { attributes, content: value.content, format: style === null ? null : code, asArray: intersects, notes: { lacking, keptAsValue, general } };
}
