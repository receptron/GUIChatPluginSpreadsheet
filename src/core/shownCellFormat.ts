// The number format a cell of a calculated sheet shows in. A formula's or a spilled cell's comes from its own format, its
// table's anchor's, or the one its formula implies (`=TO_PERCENT(…)`), so pasteValues and a calculated range read the
// same format a pasted cell is written with. Pure.

import type { CellValue } from "agentcalc/internal/types";
import type { SpillArea } from "agentcalc/internal/spillAreas";
import { isRecord } from "agentcalc/internal/guards";
import { numberFormatOf } from "./cellNumberFormat";

/** A sheet as stored, calculated without display formatting, as shown, and its spills. */
export interface ShownSheet {
  stored: readonly (readonly unknown[])[];
  values: readonly (readonly (CellValue | null)[])[];
  shown: readonly (readonly unknown[])[];
  spills: readonly SpillArea[];
  preferDDMMYYYY: boolean;
}

export const isFormula = (value: unknown): value is string => typeof value === "string" && value.startsWith("=");

const storedValueOf = (stored: unknown): unknown => (isRecord(stored) ? stored["v"] : stored);

/** A stored cell's own format, or undefined for none. */
export const formatOf = (stored: unknown): string | undefined => (isRecord(stored) && typeof stored["f"] === "string" ? stored["f"] : undefined);

/** The spill whose answer covers `row`, `col`, if any. */
const spillAt = (spills: readonly SpillArea[], row: number, col: number): SpillArea | undefined =>
  spills.find(({ area }) => area.top <= row && row <= area.bottom && area.left <= col && col <= area.right);

/** Whether `row`, `col` holds a formula, or an answer spills into it. */
export const isFormulaOrSpilled = (sheet: ShownSheet, row: number, col: number): boolean =>
  isFormula(storedValueOf(sheet.stored[row]?.[col])) || spillAt(sheet.spills, row, col) !== undefined;

/** The format a formula or spilled cell at `row`, `col` shows in: the one its number shows in (its own, its anchor's, or
 *  the one its formula implies), else its own, so text or a logical keeps an `@` or any other format the cell had. */
export function shownFormatAt(sheet: ShownSheet, row: number, col: number): string | undefined {
  const stored = sheet.stored[row]?.[col];
  const spill = spillAt(sheet.spills, row, col);
  const anchor = spill === undefined ? undefined : sheet.stored[spill.anchor.row]?.[spill.anchor.col];
  const anchorFormula = storedValueOf(anchor);
  const formula = storedValueOf(stored);
  const shown = numberFormatOf({
    stored,
    value: sheet.values[row]?.[col],
    shown: sheet.shown[row]?.[col],
    formula: isFormula(formula) ? formula : isFormula(anchorFormula) ? anchorFormula : null,
    anchorFormat: formatOf(anchor) ?? "",
    preferDDMMYYYY: sheet.preferDDMMYYYY,
  });
  return shown ?? formatOf(stored);
}
