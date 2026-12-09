// Whether the person may change a sheet's pivot tables, as Excel decides it: a protected sheet refuses unless
// its protection allows "pivotTables" (Protect Sheet's "Use PivotTable & PivotChart"). Pure.

import { allowedActionsOf, protectionOf } from "./sheetProtection";
import type { SpreadsheetSheet } from "./types";

/** Why the pivots of `sheet` (the sheet holding them) may not be changed; null when they may. */
export function pivotChangeRefusal(sheet: SpreadsheetSheet | undefined): string | null {
  if (sheet === undefined || protectionOf(sheet) === null || allowedActionsOf(sheet).has("pivotTables")) return null;
  return `sheet "${sheet.name}" is protected and does not allow changing pivot tables ("pivotTables" in its protection's "allow")`;
}
