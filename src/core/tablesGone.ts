// The Excel tables a deleted sheet takes with it, and formulas with their references to them written as `#REF!`, as Excel
// writes them: `=SUM(Sales[Amount])` becomes `=SUM(#REF!)`. Only a table the workbook can use goes with its sheet; one it
// cannot use (a bad range, a name another sheet's table took first) is not what its name reads. Pure.

import { tableSetOf, type Table, type TabledSheet } from "agentcalc/internal/tables";
import { withTableReferencesGone } from "agentcalc/internal/structuredReferences";

/** The usable tables of `sheets` standing on the sheet named `sheet` (as the workbook holds it), keyed by upper-case name. */
export function tablesOnSheet(sheets: readonly TabledSheet[], sheet: string): ReadonlyMap<string, Table> {
  const { tables } = tableSetOf(sheets);
  return new Map(Array.from(tables).filter(([, table]) => table.sheet === sheet));
}

/** How a formula is rewritten once the sheet named `sheet` is deleted from `sheets`: references to its tables `#REF!`. */
export function tablesGoneWith(sheets: readonly TabledSheet[], sheet: string): (formula: string) => string {
  const gone = tablesOnSheet(sheets, sheet);
  return (formula) => withTableReferencesGone(formula, gone);
}
