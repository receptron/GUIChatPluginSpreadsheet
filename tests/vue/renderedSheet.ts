import * as XLSX from "xlsx";
import { TABLE_ID, withHeadings } from "../../src/vue/sheetHeadings.js";

/** `values` drawn as the card draws a sheet: SheetJS's table with the letter and number headings. */
export const renderedSheet = (values: unknown[][]): string =>
  withHeadings(XLSX.utils.sheet_to_html(XLSX.utils.aoa_to_sheet(values), { id: TABLE_ID, editable: false }));
