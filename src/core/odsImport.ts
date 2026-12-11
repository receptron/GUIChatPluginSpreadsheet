// An .ods workbook as SheetJS reads it, corrected and accounted for from the file's own parts: formulas and
// hidden sheets from content.xml (odsWorkbook.ts), what the file holds that is not kept (odsDropped.ts), and
// the reply's sentences on what ODS loses besides. Pure: the parsed workbook and the package's parts in.

import { MAX_ODS_STORED_CELLS, odsTables, type OdsTable } from "./odsContent";
import { odsDroppedFeatures } from "./odsDropped";
import { correctedOdsWorkbook } from "./odsWorkbook";
import { odsNames } from "./odsNames";
import type { PackageParts } from "./zipParts";
import type { StoredXlsxWorkbook } from "./xlsxWorkbook";

export interface OpenedOds {
  workbook: StoredXlsxWorkbook;
  dropped: string[];
  note: string;
}

const CONTENT = "content.xml";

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

/** `parsed` corrected from the package's tables, its names read from content.xml, with the features its parts hold that are dropped and the reply's added sentences. */
export function openedOds(parsed: StoredXlsxWorkbook, { parts, partText }: PackageParts, tables: readonly OdsTable[]): OpenedOds {
  const { workbook, unreadable } = correctedOdsWorkbook(parsed, tables);
  const Names = odsNames(partText(CONTENT), workbook.SheetNames);
  return { workbook: { ...workbook, Workbook: { ...workbook.Workbook, Names } }, dropped: odsDroppedFeatures(parts, partText), note: odsNote(unreadable) };
}
