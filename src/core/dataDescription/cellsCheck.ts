// Whether the cells a reading names exist in the primary's bytes (Revision 25, §7: naming a sheet the bytes lack makes
// the description invalid). Only the plugin that knows a reading's extension can open the bytes to tell, so it passes
// a check in; without one, such a reading stays unverified, as it always has. Pure apart from the check it is given.

import { isRecord } from "./checks.js";
import { readingPlaces, readsUncheckedCells, TABLE1_ID } from "./table1.js";
import type { DataDescription, DataPart } from "./types.js";

export type CellsVerdict = { kind: "present" } | { kind: "absent"; problem: string } | { kind: "unknown" };

/** What a reading needs checked: its format and where its readings are. */
export type CheckedReading = Pick<DataDescription, "format" | "parts" | "extensions">;

/** Supplied by the plugin that knows the reading: what `primary` shows about the cells `reading` names. The answer is
 *  the check's to give, not to change: one changed after it is returned may be read changed. */
export type CheckCells = (reading: CheckedReading, primary: Uint8Array) => Promise<CellsVerdict>;

// Built afresh for each answer: a caller may change the verdict it was given.
export const presentCells = (): CellsVerdict => ({ kind: "present" });
export const unknownCells = (): CellsVerdict => ({ kind: "unknown" });

const isVerdict = (value: unknown): value is CellsVerdict =>
  isRecord(value) && (value["kind"] === "present" || value["kind"] === "unknown" || (value["kind"] === "absent" && typeof value["problem"] === "string"));

const tableOnly = (extensions: DataPart["extensions"] | undefined): DataPart["extensions"] =>
  extensions !== undefined && TABLE1_ID in extensions ? { [TABLE1_ID]: structuredClone(extensions[TABLE1_ID]) } : {};

/** A private copy of the reading's `table@1` settings alone: data it does not read, however deep, cannot stop the check. */
const tableReading = (reading: CheckedReading): CheckedReading => ({
  format: reading.format,
  parts: (reading.parts ?? []).map((part) => ({ id: part.id, kind: part.kind, extensions: tableOnly(part.extensions) })),
  extensions: tableOnly(reading.extensions),
});

/** Without a check: unknown for a reading naming cells only a check could show, else present. With one: its verdict on
 *  private copies of the bytes and the `table@1` settings for every `table@1` reading (a CSV reading too, as the bytes may be no CSV), and unknown
 *  when it throws or answers something else. */
export async function cellsVerdict(check: CheckCells | undefined, reading: CheckedReading, primary: Uint8Array): Promise<CellsVerdict> {
  if (check === undefined) return readsUncheckedCells(reading) ? unknownCells() : presentCells();
  if (readingPlaces(reading).length === 0) return presentCells();
  try {
    const verdict: unknown = await check(tableReading(reading), new Uint8Array(primary));
    // Copied out: a check may hand back one object it changes on its next call.
    if (!isVerdict(verdict)) return unknownCells();
    return verdict.kind === "absent" ? { kind: "absent", problem: verdict.problem } : { kind: verdict.kind };
  } catch {
    return unknownCells();
  }
}
