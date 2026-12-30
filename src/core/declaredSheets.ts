// A workbook's sheets are the `<sheet>` elements of its `<sheets>` list. SheetJS also lists a `<sheet>` found anywhere
// else in the workbook part, such as an extension's inside `extLst`, and one it lists that way can shift which part it
// reads for the others; so a workbook part with any `<sheet>` outside the list is refused, not trimmed. Pure.

import { unmetered, type WorkMeter } from "agentcalc/internal/workMeter";
import { elementsOf, firstElementOf } from "./xmlElements";

/** The `<sheet>` elements of the first `<sheets>` list in `markup` (from `plainXmlMarkup`), in order. */
export const declaredSheetElements = (markup: string, meter: WorkMeter = unmetered): { attributes: string; content: string }[] =>
  elementsOf(firstElementOf(markup, "sheets", meter)?.content ?? "", "sheet", meter);

/** Why the workbook part `markup` (from `plainXmlMarkup`) cannot be trusted to name its sheets as SheetJS read them,
 *  which listed `listedBySheetJs`; or null. A part with no sheet list is left to SheetJS. */
export function sheetListProblem(markup: string, listedBySheetJs: number): string | null {
  const declared = declaredSheetElements(markup).length;
  if (declared === 0) return null;
  const anywhere = elementsOf(markup, "sheet").length;
  return anywhere === declared && listedBySheetJs === declared ? null : "its workbook part names sheets outside its sheet list";
}
