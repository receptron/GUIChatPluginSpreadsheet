// Rows of a table that hold the same values, compared as DROPDUPLICATES compares them, so the rows a
// profile calls duplicates are the rows DROPDUPLICATES over the same table drops, empty rows apart:
// DROPDUPLICATES keeps one of several, but an empty row is a gap, not a row entered twice. Pure.

import { exactIdentity } from "agentcalc/internal/functions/table-reshape-math";
import { isSpreadsheetErrorValue } from "agentcalc/internal/spreadsheet-errors";
import type { CellValue } from "agentcalc/internal/types";

/** A row's calculated values, or null for a row with nothing in it, which is a duplicate of nothing. */
export type RowValues = readonly unknown[] | null;

/** A calculated value as DROPDUPLICATES reads it from a range: anything that is no value is empty text. */
const asCellValue = (value: unknown): CellValue =>
  typeof value === "string" || typeof value === "number" || typeof value === "boolean" || isSpreadsheetErrorValue(value) ? value : "";

/** A row's calculated values as one key, equal for rows DROPDUPLICATES calls the same. */
export const rowIdentity = (values: readonly unknown[]): string => JSON.stringify(values.map((value) => exactIdentity(asCellValue(value))));

/** The groups of indices whose rows hold the same values: each group in order, groups by their first index. */
export function duplicateRowGroups(rows: readonly RowValues[]): number[][] {
  const groups = new Map<string, number[]>();
  rows.forEach((values, index) => {
    if (values === null) return;
    const identity = rowIdentity(values);
    const group = groups.get(identity);
    if (group) group.push(index);
    else groups.set(identity, [index]);
  });
  return [...groups.values()].filter((group) => group.length > 1);
}
