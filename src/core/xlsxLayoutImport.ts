// An opened .xlsx's sheet layout read from each worksheet's markup (xlsxLayoutMarkup.ts) into the sheet's `columns`,
// `rows` and `freeze`, in place of the hidden rows and columns SheetJS read, with the sheets whose split panes were not
// kept. A sheet whose part is not found (an .xls or .ods has none) keeps what SheetJS read. Pure: parts come through
// `partText`.

import type { Freeze } from "./sheetLayout";
import { columnEntriesOf, rowEntriesOf } from "./xlsxHiddenAxes";
import { markupLayout, type MarkupLayout } from "./xlsxLayoutMarkup";
import { worksheetParts } from "./xlsxDataTableImport";
import { plainXmlMarkup } from "./xmlLexical";
import { cutText } from "./cutText";
import { listedFew } from "./listedFew";
import type { SpreadsheetSheet } from "./types";

/** The most sheets the reply names before saying how many more there are. */
const LISTED = 10;

const isFrozen = ({ rows, columns }: Freeze): boolean => rows > 0 || columns > 0;

/** `sheet` with `layout` as its `columns`, `rows` and `freeze`, each left out when it sets nothing. */
function withLayout(sheet: SpreadsheetSheet, layout: MarkupLayout): SpreadsheetSheet {
  const rest: SpreadsheetSheet = { ...sheet };
  delete rest.columns;
  delete rest.rows;
  delete rest.freeze;
  const [columns, rows] = [columnEntriesOf(layout.columns), rowEntriesOf(layout.rows)];
  return {
    ...rest,
    ...(columns.length === 0 ? {} : { columns }),
    ...(rows.length === 0 ? {} : { rows }),
    ...(isFrozen(layout.freeze) ? { freeze: layout.freeze } : {}),
  };
}

/** `sheets` with the layout each worksheet's markup writes, and the names of those whose split panes were not kept. */
export function withImportedLayout(
  sheets: readonly SpreadsheetSheet[],
  partText: (part: string) => string,
): { sheets: SpreadsheetSheet[]; splitPanes: string[] } {
  const parts = worksheetParts(plainXmlMarkup(partText("xl/workbook.xml")), plainXmlMarkup(partText("xl/_rels/workbook.xml.rels")));
  const read = sheets.map((sheet) => {
    const part = parts.get(sheet.name);
    const text = part === undefined ? "" : partText(part);
    return text === "" ? null : markupLayout(text);
  });
  return {
    sheets: sheets.map((sheet, index) => {
      const layout = read[index];
      return layout === null || layout === undefined ? sheet : withLayout(sheet, layout);
    }),
    splitPanes: sheets.filter((_, index) => read[index]?.splitPane === true).map(({ name }) => name),
  };
}

/** The reply's sentence about the sheets whose split panes were not kept, or "" for none. */
export const splitPanesNote = (sheets: readonly string[]): string =>
  sheets.length === 0
    ? ""
    : ` Split panes are not kept, only frozen ones: ${listedFew(
        sheets.map((name) => JSON.stringify(cutText(name))),
        ", ",
        LISTED,
      )}.`;
