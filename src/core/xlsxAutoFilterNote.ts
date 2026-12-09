// The reply's sentences about the AutoFilters an opened file holds: the sheets whose filter opens as their active
// view, and the filters not read, whose rows stay hidden as the file has them. Pure.

import { cutText } from "./cutText";
import { listedFew } from "./listedFew";
import { AUTO_FILTER_VIEW, type AutoFilterImportReport } from "./xlsxAutoFilterImport";
import type { AutoFilterProblem } from "./xlsxAutoFilterMarkup";

/** The most sheets or tables a sentence names before saying how many more there are. */
const LISTED = 10;

const WHY: Readonly<Record<AutoFilterProblem, string>> = {
  criteria: "custom, top 10, colour, icon, dynamic or date filters",
  range: "its range does not start at row 1, the header row of a view, or stops above rows the filter would hide",
  view: "the sheet cannot open with a filter view",
};

const quoted = (names: readonly string[]): string =>
  listedFew(
    names.map((name) => JSON.stringify(cutText(name))),
    ", ",
    LISTED,
  );

const notReadText = ({ sheet, problem }: AutoFilterImportReport["notRead"][number]): string => `${JSON.stringify(cutText(sheet))} (${WHY[problem]})`;

/** The sentences about `report`, or "" when the file holds no filter. */
export function xlsxAutoFilterNote(report: AutoFilterImportReport): string {
  return [
    report.read.length > 0 ? ` The AutoFilter of ${quoted(report.read)} opens as the sheet's active filter view "${AUTO_FILTER_VIEW}".` : "",
    report.notRead.length > 0
      ? ` AutoFilters not read, their rows kept hidden as the file has them: ${listedFew(report.notRead.map(notReadText), ", ", LISTED)}.`
      : "",
    report.tables.length > 0 ? ` The filters of Excel tables are not read; their rows stay hidden as the file has them: ${quoted(report.tables)}.` : "",
  ].join("");
}
