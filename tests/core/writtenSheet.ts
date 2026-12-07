// A plugin sheet written as plain values and formulas.

import type { SpreadsheetSheet } from "../../src/core/types.js";

export type Written = string | number | boolean;

/** A sheet named `name` holding `rows`, each value or formula a cell. */
export const sheet = (name: string, rows: Written[][]): SpreadsheetSheet => ({ name, data: rows.map((row) => row.map((v) => ({ v }))) });
