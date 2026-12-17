// OpenDocument has no 3-D reference to one cell: LibreOffice writes Excel's `Data:Other!C2` as the range
// `[$Data.C2:$Other.C2]`, and reads that range back as the cell. Pure.

/** One end of an OpenFormula reference: its sheet, if it names one, and its address in capitals. */
export interface ReferenceEnd {
  sheet: string | null;
  address: string;
}

export const CELL = /^\$?[A-Z]+\$?\d+$/;

/** Whether a range's two ends are one cell on a span of sheets, which Excel writes as that cell alone. A column or
 *  row keeps both ends, since Excel cannot write one alone. */
export const isSpanCell = (first: ReferenceEnd, last: ReferenceEnd): boolean =>
  first.sheet !== null &&
  last.sheet !== null &&
  first.sheet.toUpperCase() !== last.sheet.toUpperCase() &&
  first.address === last.address &&
  CELL.test(first.address);
