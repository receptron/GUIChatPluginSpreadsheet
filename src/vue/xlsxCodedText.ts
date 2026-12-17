// A plain text cell whose text reads as a character code (`_x0041_`, ST_Xstring), written as an inline string with
// that code's underscore coded (`_x005F_x0041_`). SheetJS writes such a text as is in a `<v>`, which Excel and
// SheetJS decode; LibreOffice does not decode a `<v>`, so the text goes in an inline string's `<t>`, which all three
// decode. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { xmlText } from "../core/odsXml";
import { encodedCharacters } from "../core/xmlCodedCharacters";

// What a reader decodes as a character: SheetJS reads `_X0041_` too.
const READ_AS_CODE = /_[xX][\da-fA-F]{4}_/;

/** Whether `text` is a string a reader would decode some of as a character code. */
export const readsAsCode = (text: unknown): text is string => typeof text === "string" && READ_AS_CODE.test(text);

/** A cell written as an inline string of plain text. */
export interface PlainTextCell {
  readonly text: string;
}

/** The text of a SheetJS cell when it is plain text that reads as a code: a string with no formula and in no array
 *  formula's range; undefined otherwise. */
export function codedTextOf(written: unknown): string | undefined {
  if (!isRecord(written) || written["t"] !== "s" || written["f"] !== undefined || written["F"] !== undefined) return undefined;
  const text = written["v"];
  return readsAsCode(text) ? text : undefined;
}

/** Each cell of a SheetJS worksheet that codedTextOf keeps, by A1 address. */
export function codedTextCells(worksheet: unknown): ReadonlyMap<string, PlainTextCell> {
  if (!isRecord(worksheet)) return new Map();
  return new Map(
    Object.entries(worksheet).flatMap(([ref, cell]): [string, PlainTextCell][] => {
      const text = ref.startsWith("!") ? undefined : codedTextOf(cell);
      return text === undefined ? [] : [[ref, { text }]];
    }),
  );
}

/** Whether a SheetJS workbook has a cell that codedTextCells keeps, on any sheet. */
export function holdsCodedText(workbook: unknown): boolean {
  const sheets = isRecord(workbook) && isRecord(workbook["Sheets"]) ? Object.values(workbook["Sheets"]) : [];
  return sheets.some((worksheet) => codedTextCells(worksheet).size > 0);
}

const FORMULA_ELEMENT = /<f[\s/>]/;

/** Whether a cell's markup carries a formula, which a patch before (a data table's `<f t="dataTable">`) may have added: the cell keeps its markup. */
export const holdsFormula = (cellXml: string): boolean => FORMULA_ELEMENT.test(cellXml);

/** `text` as the `<is>` element of an inline string, coded so it opens as itself. */
export const plainInlineStringXml = (text: string): string => `<is><t xml:space="preserve">${xmlText(encodedCharacters(text))}</t></is>`;
