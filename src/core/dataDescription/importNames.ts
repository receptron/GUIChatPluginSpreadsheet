// The names `importData` tries, in order (Revision 25, §3). Pure.

import { DESCRIPTION_SUFFIX } from "./types.js";

/** How many names `importData` tries before giving up. */
export const IMPORT_NAME_ATTEMPTS = 1000;
const RESERVED_RENAME = ".data";
const FIRST_NUMBERED = 2;

/** A name ending in the reserved description suffix would be read as a description: it is renamed. */
export const unreservedName = (name: string): string => (name.endsWith(DESCRIPTION_SUFFIX) ? name + RESERVED_RENAME : name);

/** `results.csv`, `results (2).csv`, `results (3).csv`, …; a leading dot is part of the stem. */
export function candidateNames(name: string, count = IMPORT_NAME_ATTEMPTS): string[] {
  const base = unreservedName(name);
  const dot = base.lastIndexOf(".");
  const [stem, extension] = dot > 0 ? [base.slice(0, dot), base.slice(dot)] : [base, ""];
  const numbered = Array.from({ length: Math.max(count - 1, 0) }, (_, index) => `${stem} (${index + FIRST_NUMBERED})${extension}`);
  return count > 0 ? [base, ...numbered] : [];
}
