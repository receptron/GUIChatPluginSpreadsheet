// A sheet's protection after rows or columns of one sheet are inserted or deleted: each unlocked range
// grows, shrinks or moves with its cells, as a conditional format's range does, and is gone when every cell
// of it is deleted. A range that does not read is kept as written, so it still names the problem. Pure.

import { isRecord } from "agentcalc/internal/guards";
import type { FormulaHome, SheetAxisChange } from "agentcalc/internal/referenceShift";
import { shiftedRange } from "./conditionalFormatShift";

const shiftedRanges = (ranges: readonly unknown[], home: FormulaHome, change: SheetAxisChange): unknown[] =>
  ranges.flatMap((range) => {
    const shifted = shiftedRange(range, home, change);
    return shifted === null ? [] : [shifted];
  });

/** `raw` (a sheet's `protection`, standing on `home.sheet`) after `change`; anything without unlocked ranges kept as it is. */
export function shiftedProtection(raw: unknown, home: FormulaHome, change: SheetAxisChange): unknown {
  if (!isRecord(raw) || raw["unlocked"] === undefined) return raw;
  const unlocked = raw["unlocked"];
  if (Array.isArray(unlocked)) return { ...raw, unlocked: shiftedRanges(unlocked, home, change) };
  const [one] = shiftedRanges([unlocked], home, change);
  return { ...raw, unlocked: one ?? [] };
}
