// An .ods workbook as SheetJS reads it, corrected and accounted for from the file's own parts: formulas and
// hidden sheets from content.xml (odsWorkbook.ts), what the file holds that is not kept (odsDropped.ts), and
// the reply's sentences on what ODS loses besides. Pure: the parsed workbook and the package's parts in.

import { odsTables, type OdsTable } from "./odsContent";
import { odsDroppedFeatures } from "./odsDropped";
import { correctedOdsWorkbook } from "./odsWorkbook";
import type { PackageParts } from "./zipParts";
import type { StoredXlsxWorkbook } from "./xlsxWorkbook";

export interface OpenedOds {
  workbook: StoredXlsxWorkbook;
  dropped: string[];
  note: string;
}

const CONTENT = "content.xml";
/** The most cells an .ods may make SheetJS build. A repeat count turns a few bytes into any number of cells, built
 *  before the import's own limit cuts a sheet, so a file past this is refused; a sheet is cut to far fewer anyway. */
export const MAX_ODS_STORED_CELLS = 1_000_000;

/** The tables of the package's content.xml, or throws when their repeats would make SheetJS build too many cells. */
export function checkedOdsTables({ partText }: PackageParts): OdsTable[] {
  const tables = odsTables(partText(CONTENT));
  const stored = tables.reduce((total, table) => total + table.storedCells, 0);
  if (stored > MAX_ODS_STORED_CELLS) throw new Error(`its repeated cells come to ${stored} cells; opening an .ods reads at most ${MAX_ODS_STORED_CELLS}`);
  return tables;
}

/** The sentences on formulas kept as saved values and on number formats, which ODS stores its own way. */
export function odsNote(unreadable: number): string {
  const formulas =
    unreadable > 0
      ? ` ${unreadable} ${unreadable === 1 ? "formula" : "formulas"} could not be read as Excel formulas (a link to another file, a #REF! reference, or a form not read here), so those cells hold the values saved in the file and no longer recalculate.`
      : "";
  return `${formulas} From an .ods file, number formats are kept where ODS writes them in a form Excel has; others (currency formats among them) show as General.`;
}

/** `parsed` corrected from the package's tables, with the features its parts hold that are dropped and the reply's added sentences. */
export function openedOds(parsed: StoredXlsxWorkbook, { parts, partText }: PackageParts, tables: readonly OdsTable[]): OpenedOds {
  const { workbook, unreadable } = correctedOdsWorkbook(parsed, tables);
  return { workbook, dropped: odsDroppedFeatures(parts, partText), note: odsNote(unreadable) };
}
