// The rows of a loaded CSV whose field count differs from the header's (or, without a header, the first
// row's), as pandas read_csv reports "Expected 3 fields in line 4, saw 4", and the reply's sentence. Pure.

import type { TakenRows } from "./csvRowsTaken";

export interface FieldCountMismatch {
  /** The row's number in the file, counting records from 1. */
  fileRow: number;
  fields: number;
}

/** The most rows the reply names; past it, it gives their count. */
export const MAX_NAMED_ROWS = 5;

/** The rows among the first `keptRows` of `taken` with another field count than its first row; empty rows aside. */
export function fieldCountMismatches(taken: Pick<TakenRows, "rows" | "fileRows">, keptRows: number): FieldCountMismatch[] {
  const width = taken.rows[0]?.length ?? 0;
  return taken.rows
    .slice(1, keptRows)
    .map((fields, index) => ({ fileRow: taken.fileRows[index + 1] ?? 0, fields: fields.length }))
    .filter((row) => row.fields > 0 && row.fields !== width);
}

const fieldsSaid = (count: number): string => `${count} field${count === 1 ? "" : "s"}`;

/** The sentence naming the rows with another field count than `width`, the header's when `header`; "" for none. */
export function fieldCountSaid(mismatches: readonly FieldCountMismatch[], width: number, header: boolean): string {
  const [first] = mismatches;
  if (first === undefined) return "";
  const reference = `${header ? "the header" : "the first row"} has ${width}`;
  const loaded = " They were loaded as they are: fields past the last column fill the columns to its right, and a short row ends blank.";
  if (mismatches.length === 1) return ` Row ${first.fileRow} of the file has ${fieldsSaid(first.fields)} where ${reference}.${loaded}`;
  const named = mismatches.slice(0, MAX_NAMED_ROWS).map((row) => `row ${row.fileRow} has ${row.fields}`);
  const more = mismatches.length > MAX_NAMED_ROWS ? `, and ${mismatches.length - MAX_NAMED_ROWS} more` : "";
  return ` ${mismatches.length} rows of the file do not have the ${width} fields ${header ? "the header has" : "the first row has"}: ${named.join(", ")}${more}.${loaded}`;
}
