// The reply's sentences about the slicers an opened file holds: the Excel table slicers that open as slicers of their
// table's sheet, and those not read. The features a file leaves behind name slicers only when none was found through
// its sheets, as these sentences then say nothing of them. Pure.

import { cutText } from "./cutText";
import { listedFew } from "./listedFew";
import type { SlicerImportReport, SlicerProblem } from "./xlsxSlicerImport";

/** The most slicers a sentence names before saying how many more there are. */
const LISTED = 10;

/** The feature xlsxDropped.ts names for a file's slicer parts. */
const SLICERS_FEATURE = "slicers";

const WHY: Readonly<Record<SlicerProblem, string>> = {
  source: "it filters a pivot table or other source, not a table; a slicer here filters a sheet's column",
  missing: "the file does not hold its cache, table or column",
  header: "its table's header is not on row 1, the header row of a view",
  taken: "its column has a slicer already",
};

const readText = ({ slicer, sheet, column }: SlicerImportReport["read"][number]): string =>
  `${JSON.stringify(cutText(slicer))} on ${JSON.stringify(cutText(sheet))} column ${column}`;

const notReadText = ({ slicer, problem }: SlicerImportReport["notRead"][number]): string => `${JSON.stringify(cutText(slicer))} (${WHY[problem]})`;

/** The sentences about `report`, or "" when the file holds no slicer. */
export function xlsxSlicerNote(report: SlicerImportReport): string {
  return [
    report.read.length > 0 ? ` Excel table slicers open as slicers of their table's sheet: ${listedFew(report.read.map(readText), ", ", LISTED)}.` : "",
    report.notRead.length > 0 ? ` Slicers not read: ${listedFew(report.notRead.map(notReadText), ", ", LISTED)}.` : "",
  ].join("");
}

/** The features a file leaves behind, `dropped`, without slicers once `report` accounts for each slicer found. */
export function droppedAfterSlicers(dropped: readonly string[], report: SlicerImportReport): string[] {
  const found = report.read.length + report.notRead.length > 0;
  return found ? dropped.filter((feature) => feature !== SLICERS_FEATURE) : [...dropped];
}
