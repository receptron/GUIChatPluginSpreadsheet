// A sheet's `protection` as written by a tool call, a saved file or a hand edit, read as Excel's model:
// a protected sheet locks every cell but those in its unlocked ranges. A range that cannot be read is
// left out and named, and the sheet stays protected: a typo locks an input cell, it never unprotects
// the sheet. Pure.

import { isRecord } from "../engine/guards";
import { readArea, type RuleArea } from "./conditionalFormat";

/** A protected sheet: the areas the person may still edit (0-based, inclusive). */
export interface SheetProtection {
  unlocked: RuleArea[];
}

export interface ReadProtection {
  protection: SheetProtection | null;
  problems: string[];
}

const UNPROTECTED: ReadProtection = { protection: null, problems: [] };
const KEYS: ReadonlySet<string> = new Set(["unlocked"]);

const shown = (raw: unknown): string => JSON.stringify(raw) ?? String(raw);

/** The unlocked areas `raw` gives (a list of ranges, or one range), with a line for each left out. */
function readUnlocked(raw: unknown, sheetRows: number): ReadProtection & { protection: SheetProtection } {
  if (raw === undefined) return { protection: { unlocked: [] }, problems: [] };
  const ranges: unknown[] = Array.isArray(raw) ? raw : [raw];
  const read = ranges.map((range) => ({ range, area: readArea(range, sheetRows) }));
  return {
    protection: { unlocked: read.flatMap(({ area }) => (area === null ? [] : [area])) },
    problems: read.flatMap(({ range, area }) =>
      area === null ? [`unlocked range ${shown(range)} is no A1 range on this sheet, so its cells stay locked`] : [],
    ),
  };
}

/** `raw` read as a sheet's protection: null when the sheet is not protected. */
export function readSheetProtection(raw: unknown, sheetRows: number): ReadProtection {
  if (raw === undefined || raw === null || raw === false) return UNPROTECTED;
  if (raw === true) return { protection: { unlocked: [] }, problems: [] };
  if (!isRecord(raw)) return { protection: { unlocked: [] }, problems: [`protection ${shown(raw)} is not true, false or an object; the sheet is protected`] };
  const read = readUnlocked(raw["unlocked"], sheetRows);
  const unknown = Object.keys(raw)
    .filter((key) => !KEYS.has(key))
    .map((key) => `"${key}" is no protection property`);
  return { protection: read.protection, problems: [...unknown, ...read.problems] };
}

/** A sheet's own protection read, its whole columns reaching its last row. */
export const readProtectionOf = (sheet: { protection?: unknown; data?: unknown } | undefined): ReadProtection =>
  readSheetProtection(sheet?.protection, Array.isArray(sheet?.data) ? sheet.data.length : 0);

/** The protection `sheet` gives; null when it is not protected. */
export const protectionOf = (sheet: { protection?: unknown; data?: unknown } | undefined): SheetProtection | null => readProtectionOf(sheet).protection;
