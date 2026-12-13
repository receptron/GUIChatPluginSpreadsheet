// The reply's sentence on what an .ods file could not keep as the workbook has it (odsWorkbookWrite.ts): functions
// LibreOffice does not have, formulas OpenFormula cannot hold, number formats ODS has no style for here, and names
// left out. Pure.

import { cutText } from "./cutText";
import { listedFew } from "./listedFew";
import type { OdsReport } from "./odsWorkbookWrite";

const counted = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

/** What `report` says the file could not keep, "" for nothing. */
export function odsShortfall(report: OdsReport): string {
  const parts = [
    report.lacking.length === 0 ? "" : `LibreOffice has no ${listedFew(report.lacking, ", ")}, so it shows #NAME? there when it recalculates`,
    report.keptAsValues.length === 0
      ? ""
      : `${counted(report.keptAsValues.length, "formula", "formulas")} OpenFormula cannot hold kept as values (${listedFew(
          report.keptAsValues.map((cell) => cutText(cell)),
          ", ",
        )})`,
    report.generalCells === 0
      ? ""
      : `${counted(report.generalCells, "number cell shows", "number cells show")} in General, as ODS has no style here for its format`,
    report.droppedNames.length === 0
      ? ""
      : `${counted(report.droppedNames.length, "name", "names")} OpenFormula cannot define left out (${listedFew(
          report.droppedNames.map((name) => cutText(name)),
          ", ",
        )})`,
  ];
  return parts.filter((part) => part !== "").join("; ");
}
