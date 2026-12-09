// Which sheets a tab bar edit starts from. Pure.

import type { SpreadsheetSheet } from "../core/types";

/** The sheets last sent, when they hold the sheets the tabs show, in that order; else null, since a tab's
 *  place would then name another sheet in them. A cell edit still saving is in them, so the edit keeps it. */
export function tabEditBase(latest: readonly SpreadsheetSheet[], shown: readonly SpreadsheetSheet[]): SpreadsheetSheet[] | null {
  const sameTabs = latest.length === shown.length && latest.every((sheet, index) => sheet.name === shown[index]?.name);
  return sameTabs ? [...latest] : null;
}
