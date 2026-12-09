// The reply's sentences about the AutoFilters an opened file holds, a sheet's own and an Excel table's: those that open
// as their sheet's active view, and those not read, whose rows stay hidden as the file has them. Pure.

import { cutText } from "./cutText";
import { listedFew } from "./listedFew";
import { AUTO_FILTER_VIEW, type AutoFilterImportReport, type TableFilterProblem } from "./xlsxAutoFilterImport";

/** The most sheets or tables a sentence names before saying how many more there are. */
const LISTED = 10;

const WHY: Readonly<Record<TableFilterProblem, string>> = {
  criteria: "top 10, colour, icon, dynamic, date or unreadable custom filters",
  range: "its range does not start at row 1, the header row of a view, or stops above rows the filter would hide",
  view: "the sheet cannot open with a filter view",
  another: "its sheet holds another filter, and a sheet opens with one filter view",
};

const quoted = (names: readonly string[]): string =>
  listedFew(
    names.map((name) => JSON.stringify(cutText(name))),
    ", ",
    LISTED,
  );

const notReadText = (name: string, problem: TableFilterProblem): string => `${JSON.stringify(cutText(name))} (${WHY[problem]})`;

const tableReadText = ({ table, sheet }: AutoFilterImportReport["tablesRead"][number]): string =>
  `${JSON.stringify(cutText(table))} on ${JSON.stringify(cutText(sheet))}`;

/** The sentences about `report`, or "" when the file holds no filter. */
export function xlsxAutoFilterNote(report: AutoFilterImportReport): string {
  return [
    report.read.length > 0 ? ` The AutoFilter of ${quoted(report.read)} opens as the sheet's active filter view "${AUTO_FILTER_VIEW}".` : "",
    report.notRead.length > 0
      ? ` AutoFilters not read, their rows kept hidden as the file has them: ${listedFew(
          report.notRead.map(({ sheet, problem }) => notReadText(sheet, problem)),
          ", ",
          LISTED,
        )}.`
      : "",
    report.tablesRead.length > 0
      ? ` The filter of each Excel table here opens as its sheet's active filter view, named after the table: ${listedFew(report.tablesRead.map(tableReadText), ", ", LISTED)}.`
      : "",
    report.tablesNotRead.length > 0
      ? ` Filters of Excel tables not read, their rows kept hidden as the file has them: ${listedFew(
          report.tablesNotRead.map(({ table, problem }) => notReadText(table, problem)),
          ", ",
          LISTED,
        )}.`
      : "",
  ].join("");
}
