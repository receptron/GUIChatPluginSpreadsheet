// A workbook's sheets are the `<sheet>` elements of its `<sheets>` list. SheetJS also lists a `<sheet>` found anywhere
// else in the workbook part, such as an extension's inside `extLst`, which the schema places after the list. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { unmetered, type WorkMeter } from "agentcalc/internal/workMeter";
import { elementsOf, firstElementOf } from "./xmlElements";
import type { StoredXlsxWorkbook } from "./xlsxWorkbook";

/** The `<sheet>` elements of the first `<sheets>` list in `markup` (from `plainXmlMarkup`), in order. */
export const declaredSheetElements = (markup: string, meter: WorkMeter = unmetered): { attributes: string; content: string }[] =>
  elementsOf(firstElementOf(markup, "sheets", meter)?.content ?? "", "sheet", meter);

/** Is `name` a defined name scoped to a sheet at `count` or past it? */
const scopedPast = (name: unknown, count: number): boolean => isRecord(name) && typeof name["Sheet"] === "number" && name["Sheet"] >= count;

/** `workbook` with only the sheets `declared` names, in order; or a sentence when SheetJS's list does not start with
 *  them, or repeats one of them after. A workbook part with no sheet list (`declared` empty) is left as SheetJS read it. */
export function onlyDeclaredSheets(workbook: StoredXlsxWorkbook, declared: readonly string[]): StoredXlsxWorkbook | string {
  const count = declared.length;
  if (count === 0 || workbook.SheetNames.length === count) return workbook;
  const outside = workbook.SheetNames.slice(count);
  // A sheet outside the list named like one inside it has replaced that sheet's cells in what SheetJS read.
  const listedFirst = declared.every((name, index) => workbook.SheetNames[index] === name) && !outside.some((name) => declared.includes(name));
  if (!listedFirst) return "its workbook part names sheets outside its sheet list";
  const book = workbook.Workbook;
  return {
    ...workbook,
    SheetNames: [...declared],
    Sheets: Object.fromEntries(Object.entries(workbook.Sheets).filter(([name]) => declared.includes(name))),
    Workbook: book && { ...book, Sheets: book.Sheets?.slice(0, count), Names: book.Names?.filter((name) => !scopedPast(name, count)) },
  };
}
