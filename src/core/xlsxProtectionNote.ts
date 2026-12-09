// The reply's sentences about the sheet protection an opened file kept: which sheets came back protected, and
// what of their protection could not come with them. Pure.

import { cutText } from "./cutText";
import { listedFew } from "./listedFew";
import { MAX_IMPORTED_UNLOCKED_RANGES } from "./xlsxUnlockedRanges";
import type { ProtectionImportReport } from "./xlsxProtectionImport";

/** The most sheets a sentence names before saying how many more there are. */
const LISTED_SHEETS = 10;

const quoted = (names: readonly string[]): string =>
  listedFew(
    names.map((name) => JSON.stringify(cutText(name))),
    ", ",
    LISTED_SHEETS,
  );

const optionsText = ({ sheet, options }: ProtectionImportReport["optionsNotKept"][number]): string =>
  `${JSON.stringify(cutText(sheet))} (${options.join(", ")})`;

/** The sentences about `report`, or "" when no sheet was protected. */
export function xlsxProtectionNote(report: ProtectionImportReport): string {
  if (report.protectedSheets.length === 0) return "";
  return [
    ` Sheet protection was kept: ${quoted(report.protectedSheets)}.`,
    report.passworded.length > 0 ? ` Passwords are not kept, so these sheets open protected without one: ${quoted(report.passworded)}.` : "",
    report.optionsNotKept.length > 0
      ? ` Protect Sheet options with no counterpart here were not kept: ${listedFew(report.optionsNotKept.map(optionsText), ", ", LISTED_SHEETS)}.`
      : "",
    report.cut.length > 0
      ? ` Only the first ${MAX_IMPORTED_UNLOCKED_RANGES} unlocked ranges of a sheet are kept; the rest stay locked: ${quoted(report.cut)}.`
      : "",
  ].join("");
}
