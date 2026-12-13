// The reply's sentences about the cell styles an opened .xlsx could not keep whole: what of them, by kind, on which
// sheets, and the sheets whose styled blank cells past the cells loaded were left out. Pure.

import { cutText } from "./cutText";
import { listedFew } from "./listedFew";
import type { SheetStyleLoss, StyleImportReport } from "./xlsxCellStyleImport";
import { MAX_STYLE_ENTRIES } from "./xlsxStyleImport";
import { MAX_IMPORTED_RUNS } from "./xlsxRunsImport";

/** The most sheets a sentence names before saying how many more there are. */
const LISTED_SHEETS = 10;

const LOSS_TEXTS: Readonly<Record<SheetStyleLoss, string>> = {
  font: "heading (theme) fonts, a face or size a style cannot hold, and font parts such as accounting underlines, superscript and outline",
  colour: "theme, indexed and tinted colours, and patterned and gradient fills",
  border: "border lines other than thin, medium, thick and double, coloured lines, and diagonal and inner lines",
  alignment: "alignment other than left, center, right, justify, top, middle and bottom, indent and rotation (fill, distributed, shrink to fit, reading order)",
  "row or column": "a row's or column's own style, which reaches the cells the file does not write",
  "unread format": `cell formats past the first ${MAX_STYLE_ENTRIES} the styles part lists, or that it does not list, whose cells take no style`,
  "rich text": `rich text in a cell whose text is read otherwise, such as a hyperlink's, or past the first ${MAX_IMPORTED_RUNS} runs of the workbook; those cells keep their plain text`,
};
const LOSS_ORDER: readonly SheetStyleLoss[] = ["font", "colour", "border", "alignment", "row or column", "unread format", "rich text"];

const quoted = (names: readonly string[]): string =>
  listedFew(
    names.map((name) => JSON.stringify(cutText(name))),
    ", ",
    LISTED_SHEETS,
  );

/** One clause per kind of loss, with the sheets it was on. */
const lossClauses = (lost: StyleImportReport["lost"]): string[] =>
  LOSS_ORDER.flatMap((kind) => {
    const sheets = lost.filter(({ parts }) => parts.includes(kind)).map(({ sheet }) => sheet);
    return sheets.length === 0 ? [] : [`${LOSS_TEXTS[kind]} (${quoted(sheets)})`];
  });

/** The sentences about `report`, or "" when every style was kept. */
export function xlsxStyleNote(report: StyleImportReport): string {
  const clauses = lossClauses(report.lost);
  return [
    clauses.length > 0 ? ` Not kept from the cell styles: ${clauses.join("; ")}.` : "",
    report.defaultFont
      ? " The workbook's default font (its face, size, colour, weight or parts such as underline) is not kept: its cells take the font the Download writes."
      : "",
    report.blanksLeftOut.length > 0 ? ` Styled blank cells past the cells loaded were left out: ${quoted(report.blanksLeftOut)}.` : "",
  ].join("");
}
